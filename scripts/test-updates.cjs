#!/usr/bin/env node
/* Test builds that update over the air: the two guards and the push.
 *
 *   node scripts/test-updates.cjs push [--note "what changed"]
 *   node scripts/test-updates.cjs before-build    (called by the build script)
 *   node scripts/test-updates.cjs after-build     (called by the build script)
 *
 * The Google Play closed test has a track of its own (channel `closed`,
 * runtime version `play-36`), built in Expo's cloud from the `closed-test`
 * profile. Its commands:
 *
 *   node scripts/test-updates.cjs closed-build [--run]
 *       checks the tree and prints the cloud build it would start; --run starts it
 *   node scripts/test-updates.cjs closed-record --version-code 36 --commit <sha>
 *       after that build, from the same commit: writes scripts/closed-test-build.json
 *   node scripts/test-updates.cjs push --track closed [--note "what changed"]
 *       the push, to the closed channel only
 *
 * A push without --track goes to `test` only; no command sends one export to
 * both channels.
 *
 * A pushed version holds only the game's script, pictures and sounds. Sent to
 * an installed app that lacks a phone-level part it needs, it would crash. So
 * the phone-level parts are hashed one by one: the build writes them down in
 * scripts/test-update-build.json, and a push is refused when they differ.
 *
 * Expo's own fingerprint covers the libraries, our native module and the
 * configuration. It leaves `android/` out, because that folder is git-ignored
 * and Expo takes it for generated; ours is kept by hand, so it is hashed here.
 *
 * There is one channel, `test`, and no option for another.
 * Design: docs/superpowers/specs/2026-12-23-test-updates-design.md */
/* global __dirname */
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const TEST_BUILD_ENV = require("./test-build-env.json");
const TEST_UPDATES = require("../src/config/testUpdates.json");
const CLOSED_UPDATES = require("../src/config/closedTestUpdates.json");

const ROOT = path.resolve(__dirname, "..");
const INSTALLED_BUILD_FILE = path.join(__dirname, "test-update-build.json");
const CLOSED_BUILD_FILE = path.join(__dirname, "closed-test-build.json");
const LOCAL_ONLY_PATHS = path.join(__dirname, "local-only-paths.gitignore");
const WORK_DIR = path.join(ROOT, ".local", "tmp", "test-updates");
const PENDING_BUILD_FILE = path.join(WORK_DIR, "pending-build.json");
const EXPORT_DIR = path.join(WORK_DIR, "export");
const NOTE_LIMIT = 120;

// --- Guards ---------------------------------------------------------------

function changedParts(before, after) {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...names].filter((name) => before[name] !== after[name]).sort();
}

function list(names) {
  const shown = names.slice(0, 20).map((name) => `  - ${name}`);
  if (names.length > shown.length) shown.push(`  ... and ${names.length - shown.length} more`);
  return shown.join("\n");
}

/** Throws unless the installed test build can run what this tree would push. */
function checkPush({ installed, runtimeVersion, parts, track = "test" }) {
  if (!installed) {
    throw new Error(
      track === "closed"
        ? "No closed-test build is recorded in scripts/closed-test-build.json. Record one first (closed-record)."
        : "No test build is recorded in scripts/test-update-build.json. Build one first.",
    );
  }
  if (runtimeVersion !== installed.runtimeVersion) {
    throw new Error(
      `This tree has runtime version ${runtimeVersion}, the installed build ${installed.versionCode} has ${installed.runtimeVersion}. This change needs a new build, installed by hand.`,
    );
  }
  const changed = changedParts(installed.parts, parts);
  if (changed.length > 0) {
    throw new Error(
      `Phone-level parts differ from the installed build ${installed.versionCode}:\n${list(changed)}\nThis change needs a new build with a new runtimeVersion (src/config/testUpdates.json), installed by hand.`,
    );
  }
}

/** Throws when a build would carry the runtime version of an earlier build
 *  with other phone-level parts: a push for one would then reach the other. */
function checkBuild({ installed, runtimeVersion, parts, track = "test" }) {
  if (!installed || runtimeVersion !== installed.runtimeVersion) return;
  const changed = changedParts(installed.parts, parts);
  if (changed.length === 0) return;
  const where =
    track === "closed"
      ? "src/config/closedTestUpdates.json"
      : "src/config/testUpdates.json and in android/app/src/main/res/values/strings.xml";
  throw new Error(
    `Phone-level parts differ from build ${installed.versionCode}, which also has runtime version ${runtimeVersion}:\n${list(changed)}\nGive this build a new runtimeVersion in ${where}.`,
  );
}

/** What in the hand-kept `android/` folder disagrees with app.config.ts. */
function androidProblems({ manifest, strings, config }) {
  const found = {};
  for (const [tag] of manifest.matchAll(/<meta-data\b[^>]*>/g)) {
    const name = /android:name="expo\.modules\.updates\.([^"]+)"/.exec(tag)?.[1];
    const value = /android:value="([^"]*)"/.exec(tag)?.[1];
    if (name && value !== undefined) found[name] = value.replaceAll("&quot;", '"');
  }
  const wanted = {
    ENABLED: "true",
    EXPO_UPDATE_URL: config.updates.url,
    EXPO_UPDATES_CHECK_ON_LAUNCH: "ALWAYS",
    EXPO_UPDATES_LAUNCH_WAIT_MS: String(config.updates.fallbackToCacheTimeout),
    EXPO_RUNTIME_VERSION: "@string/expo_runtime_version",
    UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY: JSON.stringify(config.updates.requestHeaders),
  };
  const problems = Object.entries(wanted)
    .filter(([name, value]) => found[name] !== value)
    .map(([name, value]) => `AndroidManifest.xml ${name} is ${found[name]}, not ${value}`);
  const runtime = /<string name="expo_runtime_version"[^>]*>([^<]*)</.exec(strings)?.[1];
  if (runtime !== config.runtimeVersion) {
    problems.push(`strings.xml expo_runtime_version is ${runtime}, not ${config.runtimeVersion}`);
  }
  return problems;
}

const LEFT_BY_BUILDS = new Set(["build", ".gradle", ".cxx", ".kotlin", "local.properties"]);

/** One hash a file, without what a build leaves behind. */
function folderHashes(root, folder) {
  const hashes = {};
  const visit = (relative) => {
    const entries = fs.readdirSync(path.join(root, relative), { withFileTypes: true });
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (LEFT_BY_BUILDS.has(entry.name)) continue;
      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) visit(child);
      else {
        const bytes = fs.readFileSync(path.join(root, child));
        hashes[child] = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
      }
    }
  };
  visit(folder);
  return hashes;
}

/** Every phone-level part of this tree and its hash. The closed track is
 *  built in Expo's cloud, which never sees the hand-kept android/ folder: its
 *  parts are Expo's fingerprint alone, under the closed-test environment. */
async function phoneLevelParts(track = "test") {
  const { createFingerprintAsync, SourceSkips } = require("expo/fingerprint");
  const { sources } = await createFingerprintAsync(ROOT, {
    platforms: ["android"],
    silent: true,
    // None of these reach the phone-level parts of a build made here.
    sourceSkips:
      SourceSkips.GitIgnore |
      SourceSkips.PackageJsonScriptsAll |
      SourceSkips.ExpoConfigExtraSection,
  });
  const parts = {};
  for (const source of sources) {
    const name = source.type === "contents" ? source.id : source.filePath;
    // eas.json configures Expo's build service, which does not make this build.
    if (name === "android" || name === "eas.json") continue;
    if (!source.hash) throw new Error(`Expo's fingerprint gave no hash for ${name}.`);
    parts[name] = source.hash.slice(0, 16);
  }
  return track === "closed" ? parts : { ...parts, ...folderHashes(ROOT, "android") };
}

// --- Push -----------------------------------------------------------------

function checkNote(note) {
  if (!note || /[\r\n]/.test(note) || note.length > NOTE_LIMIT) {
    throw new Error(`The note must be one line of 1 to ${NOTE_LIMIT} characters.`);
  }
  return note;
}

function readPushArgs(args) {
  const usage = new Error(
    'Usage: node scripts/test-updates.cjs push [--track closed] [--note "what changed"]\nWithout --track it publishes to the test channel only; with it, to the closed channel only. No other option.',
  );
  let note = null;
  let track = "test";
  const seen = new Set();
  for (let index = 0; index < args.length; index += 2) {
    const [name, value] = [args[index], args[index + 1]];
    if (seen.has(name) || value === undefined || value.startsWith("--")) throw usage;
    seen.add(name);
    if (name === "--note") note = checkNote(value);
    else if (name === "--track" && value === "closed") track = "closed";
    else throw usage;
  }
  return { note, track };
}

function checkTree(status) {
  if (status.trim() === "") return;
  throw new Error(`Commit or remove these changes first:\n${status.trimEnd()}`);
}

function updateArgs({ note, inputDir, track = "test" }) {
  return [
    "update",
    "--channel",
    track === "closed" ? CLOSED_UPDATES.channel : TEST_UPDATES.channel,
    "--platform",
    "android",
    "--message",
    note,
    "--input-dir",
    inputDir,
    "--skip-bundler",
    "--environment",
    "preview",
    "--non-interactive",
  ];
}

/** The test build's environment. Nothing the shell holds can change what kind
 *  of version is exported. */
function testBuildEnvironment(current, note, track = "test") {
  const kept = Object.entries(current).filter(
    ([name]) => !/^(EXPO_PUBLIC_|ADMOB_|BLASTDOWN_)/i.test(name),
  );
  return {
    ...Object.fromEntries(kept),
    ...TEST_BUILD_ENV,
    ...(track === "closed" ? { BLASTDOWN_UPDATE_TRACK: "closed" } : {}),
    NODE_ENV: "production",
    CI: "1",
    EXPO_NO_DOTENV: "1",
    EXPO_NO_TELEMETRY: "1",
    ...(note ? { BLASTDOWN_TEST_UPDATE_NOTE: note } : {}),
  };
}

function enterTestBuildEnvironment(track = "test") {
  const env = testBuildEnvironment(process.env, undefined, track);
  for (const name of Object.keys(process.env)) if (!(name in env)) delete process.env[name];
  Object.assign(process.env, env);
}

function readConfig() {
  const { getConfig } = require("expo/config");
  return getConfig(ROOT, { isPublicConfig: true, skipSDKVersionRequirement: true }).exp;
}

function readInstalledBuild(track = "test") {
  const file = track === "closed" ? CLOSED_BUILD_FILE : INSTALLED_BUILD_FILE;
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function run(label, command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${label} failed (exit ${result.status}).`);
  return result;
}

function git(...args) {
  return run("git", "git", args, { stdio: "pipe", encoding: "utf8" }).stdout;
}

/** One JSON part of the server's multipart answer, or null. */
function readPart(contentType, body, name) {
  const boundary = /boundary="?([^";]+)/.exec(contentType)?.[1];
  const part = (boundary ? body.split(`--${boundary}`) : []).find((text) =>
    text.includes(`name="${name}"`),
  );
  return part ? JSON.parse(part.slice(part.indexOf("\r\n\r\n"))) : null;
}

/** The version the server hands out, which is what a phone reads. */
function readServed(contentType, body) {
  const manifest = readPart(contentType, body, "manifest");
  if (!manifest) throw new Error("The update server hands out no version.");
  return manifest;
}

/** How a phone running the version before asks for the new main file. */
function mainFileRequest(contentType, body, previousId) {
  const { id, launchAsset } = readServed(contentType, body);
  const extensions = readPart(contentType, body, "extensions");
  return {
    url: launchAsset.url,
    headers: {
      ...extensions?.assetRequestHeaders?.[launchAsset.key],
      "accept-encoding": "gzip",
      "a-im": "bsdiff",
      "expo-requested-update-id": id,
      ...(previousId ? { "expo-current-update-id": previousId } : {}),
    },
  };
}

/** Throws unless this is the version just pushed, made as a test version. */
function checkServed(manifest, expected) {
  const extra = manifest.extra?.expoClient?.extra ?? {};
  const wrong = [
    ["environment", extra.appEnv, "preview"],
    ["runtime version", manifest.runtimeVersion, expected.runtimeVersion],
    ["note", extra.testUpdateNote, expected.note],
  ].filter(([, got, wanted]) => got !== wanted);
  if (wrong.length === 0) return;
  throw new Error(
    `The server does not hand out this push: ${wrong
      .map(([name, got, wanted]) => `${name} is ${got}, not ${wanted}`)
      .join("; ")}.`,
  );
}

/** Asks for the newest version exactly as an installed test build does. */
async function fetchServed(config, previousId = null) {
  const response = await fetch(config.updates.url, {
    headers: {
      accept: "multipart/mixed,application/expo+json,application/json",
      "expo-platform": "android",
      "expo-protocol-version": "1",
      "expo-runtime-version": config.runtimeVersion,
      ...config.updates.requestHeaders,
    },
  });
  if (!response.ok) throw new Error(`The update server answered ${response.status}.`);
  const answer = [response.headers.get("content-type") ?? "", await response.text()];
  return { manifest: readServed(...answer), mainFile: mainFileRequest(...answer, previousId) };
}

/** Downloads the main file once, exactly as a phone does. The first such request
 *  after a push is slow (4 to 7 seconds measured, about 1 afterwards) and a phone
 *  waits only 4. A plain download did not help. */
async function fetchMainFileOnce({ url, headers }) {
  try {
    const response = await fetch(url, { headers });
    await response.arrayBuffer();
    if (!response.ok) throw new Error(`answer ${response.status}`);
  } catch (error) {
    console.log(`The first download failed (${error.message}); a phone may need a second open.`);
  }
}

async function push(args) {
  const { note: givenNote, track } = readPushArgs(args);
  const channel = track === "closed" ? CLOSED_UPDATES.channel : TEST_UPDATES.channel;
  enterTestBuildEnvironment(track);
  checkTree(
    git(
      "-c",
      "core.quotepath=false",
      "-c",
      `core.excludesFile=${LOCAL_ONLY_PATHS}`,
      "status",
      "--porcelain",
      "-uall",
    ),
  );
  const commit = git("log", "-1", "--format=%h").trim();
  const summary = git("log", "-1", "--format=%s").trim();
  const note = checkNote(givenNote ?? summary.slice(0, NOTE_LIMIT));

  const config = readConfig();
  console.log("Comparing phone-level parts with the installed build...");
  const installed = readInstalledBuild(track);
  checkPush({
    installed,
    runtimeVersion: config.runtimeVersion,
    parts: await phoneLevelParts(track),
    track,
  });

  const env = testBuildEnvironment(process.env, note, track);
  fs.rmSync(EXPORT_DIR, { recursive: true, force: true });
  run(
    "The export",
    process.execPath,
    [
      require.resolve("expo/bin/cli"),
      "export",
      "--platform",
      "android",
      "--clear",
      "--dump-assetmap",
      "--output-dir",
      EXPORT_DIR,
    ],
    { env },
  );

  // The version phones hold now; there is none before the first push.
  const previousId = await fetchServed(config).then(
    ({ manifest }) => manifest.id,
    () => null,
  );

  const { version } = require("../eas.json").cli;
  const npx = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
  run(
    "The publish",
    process.execPath,
    [npx, "--yes", `eas-cli@${version}`, ...updateArgs({ note, inputDir: EXPORT_DIR, track })],
    {
      env: {
        ...env,
        // eas.json has requireCommit, which also counts untracked files. The
        // tree was checked above; this names the same local folders to it.
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "core.excludesFile",
        GIT_CONFIG_VALUE_0: LOCAL_ONLY_PATHS,
      },
    },
  );

  const served = await fetchServed(config, previousId)
    .then(async ({ manifest, mainFile }) => {
      checkServed(manifest, { note, runtimeVersion: config.runtimeVersion });
      await fetchMainFileOnce(mainFile);
      return manifest;
    })
    .catch((error) => {
      throw new Error(
        `The version WAS published, but the check afterwards failed: ${error.message}`,
      );
    });
  console.log(
    [
      "",
      `Pushed to the ${channel} channel, for installed build ${installed.versionCode} (${config.runtimeVersion}).`,
      `  Note:    ${note}`,
      `  Commit:  ${commit} ${summary}`,
      `  Time:    ${served.createdAt}`,
      `  Id:      ${served.id}`,
    ].join("\n"),
  );
}

// --- Build ----------------------------------------------------------------

async function beforeBuild() {
  enterTestBuildEnvironment();
  const config = readConfig();
  const main = path.join(ROOT, "android", "app", "src", "main");
  const problems = androidProblems({
    manifest: fs.readFileSync(path.join(main, "AndroidManifest.xml"), "utf8"),
    strings: fs.readFileSync(path.join(main, "res", "values", "strings.xml"), "utf8"),
    config,
  });
  if (problems.length > 0) {
    throw new Error(`android/ does not match app.config.ts:\n${list(problems)}`);
  }
  const { runtimeVersion } = config;
  const parts = await phoneLevelParts();
  checkBuild({ installed: readInstalledBuild(), runtimeVersion, parts });
  fs.mkdirSync(WORK_DIR, { recursive: true });
  fs.writeFileSync(PENDING_BUILD_FILE, JSON.stringify({ runtimeVersion, parts }));
  console.log(
    `Building runtime version ${runtimeVersion}, ${Object.keys(parts).length} phone-level parts.`,
  );
}

async function afterBuild() {
  enterTestBuildEnvironment();
  const pending = JSON.parse(fs.readFileSync(PENDING_BUILD_FILE, "utf8"));
  const changed = changedParts(pending.parts, await phoneLevelParts());
  if (changed.length > 0) {
    throw new Error(`Phone-level parts changed during the build; build again:\n${list(changed)}`);
  }
  const output = path.join(ROOT, "android/app/build/outputs/apk/release/output-metadata.json");
  const { versionCode } = JSON.parse(fs.readFileSync(output, "utf8")).elements[0];
  fs.writeFileSync(
    INSTALLED_BUILD_FILE,
    `${JSON.stringify({ versionCode, ...pending }, null, 2)}\n`,
  );
  fs.rmSync(PENDING_BUILD_FILE);
  console.log(`Recorded build ${versionCode} in scripts/test-update-build.json. Commit that file.`);
}

// --- The closed test's cloud build ------------------------------------------

/** What `eas` is asked to run for the closed test's build. */
function closedBuildArgs() {
  return ["build", "--profile", "closed-test", "--platform", "android"];
}

function readBuildArgs(args) {
  if (args.length === 0) return { run: false };
  if (args.length === 1 && args[0] === "--run") return { run: true };
  throw new Error("Usage: node scripts/test-updates.cjs closed-build [--run]");
}

function readRecordArgs(args) {
  const usage = new Error(
    "Usage: node scripts/test-updates.cjs closed-record --version-code <number> --commit <sha>",
  );
  if (args.length !== 4 || args[0] !== "--version-code" || args[2] !== "--commit") throw usage;
  const versionCode = Number(args[1]);
  const commit = args[3];
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0 || !/^[0-9a-f]{7,40}$/.test(commit)) {
    throw usage;
  }
  return { versionCode, commit };
}

/** The record of a closed-test build, made only from the commit it was built
 *  from and with the closed track's runtime version, and never over an earlier
 *  record that has the same runtime version with other phone-level parts. */
function closedBuildRecord({ versionCode, commit, head, runtimeVersion, parts, previous = null }) {
  if (!head.startsWith(commit)) {
    throw new Error(
      `This tree is at ${head.slice(0, 12)}, not ${commit}. Check out the commit the build was made from (clean) and run this again.`,
    );
  }
  if (runtimeVersion !== CLOSED_UPDATES.runtimeVersion) {
    throw new Error(
      `The closed track's runtime version is ${runtimeVersion}, not ${CLOSED_UPDATES.runtimeVersion}.`,
    );
  }
  checkBuild({ installed: previous, runtimeVersion, parts, track: "closed" });
  return { versionCode, runtimeVersion, commit, parts };
}

/** The environment `eas build` is started with: eas.json has requireCommit,
 *  which also counts untracked files; the tree was checked, and this names the
 *  same local folders to it. */
function closedBuildEnvironment(current) {
  return {
    ...current,
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "core.excludesFile",
    GIT_CONFIG_VALUE_0: LOCAL_ONLY_PATHS,
  };
}

function cleanTreeStatus() {
  return git(
    "-c",
    "core.quotepath=false",
    "-c",
    `core.excludesFile=${LOCAL_ONLY_PATHS}`,
    "status",
    "--porcelain",
    "-uall",
  );
}

async function closedBuild(args) {
  const { run: start } = readBuildArgs(args);
  checkTree(cleanTreeStatus());
  enterTestBuildEnvironment("closed");
  const config = readConfig();
  if (config.runtimeVersion !== CLOSED_UPDATES.runtimeVersion) {
    throw new Error(
      `The closed track resolves to ${config.runtimeVersion}, not ${CLOSED_UPDATES.runtimeVersion}.`,
    );
  }
  // Refused before anything is built: a second closed build with the runtime
  // version of the recorded one but other phone-level parts (review of
  // 2027-01-01).
  checkBuild({
    installed: readInstalledBuild("closed"),
    runtimeVersion: config.runtimeVersion,
    parts: await phoneLevelParts("closed"),
    track: "closed",
  });
  const { version } = require("../eas.json").cli;
  const commit = git("log", "-1", "--format=%h").trim();
  const shown = [
    `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.excludesFile GIT_CONFIG_VALUE_0=${LOCAL_ONLY_PATHS}`,
    `npx --yes eas-cli@${version} ${closedBuildArgs().join(" ")}`,
  ].join(" \\\n  ");
  console.log(
    `Closed-test build from commit ${commit}, runtime version ${config.runtimeVersion}:\n  ${shown}`,
  );
  if (!start) {
    console.log("\nNothing was started. Run again with --run to start it.");
    return;
  }
  const npx = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
  run(
    "The cloud build",
    process.execPath,
    [npx, "--yes", `eas-cli@${version}`, ...closedBuildArgs()],
    {
      env: closedBuildEnvironment(process.env),
    },
  );
  console.log(
    `\nWhen the build has finished, from this same commit (${commit}):\n  node scripts/test-updates.cjs closed-record --version-code <its version code> --commit ${commit}`,
  );
}

async function closedRecord(args) {
  const { versionCode, commit } = readRecordArgs(args);
  checkTree(cleanTreeStatus());
  const head = git("rev-parse", "HEAD").trim();
  enterTestBuildEnvironment("closed");
  const config = readConfig();
  const record = closedBuildRecord({
    versionCode,
    commit,
    head,
    runtimeVersion: config.runtimeVersion,
    parts: await phoneLevelParts("closed"),
    previous: readInstalledBuild("closed"),
  });
  fs.writeFileSync(CLOSED_BUILD_FILE, `${JSON.stringify(record, null, 2)}\n`);
  console.log(
    `Recorded closed-test build ${versionCode} (${record.runtimeVersion}, ${Object.keys(record.parts).length} phone-level parts) in scripts/closed-test-build.json. Commit that file.`,
  );
}

module.exports = {
  closedBuildArgs,
  closedBuildEnvironment,
  closedBuildRecord,
  readBuildArgs,
  readRecordArgs,
  androidProblems,
  checkBuild,
  checkPush,
  checkServed,
  checkTree,
  folderHashes,
  mainFileRequest,
  readPushArgs,
  readServed,
  testBuildEnvironment,
  updateArgs,
};

if (require.main === module) {
  const [command, ...args] = process.argv.slice(2);
  const commands = {
    push: () => push(args),
    "before-build": beforeBuild,
    "after-build": afterBuild,
    "closed-build": () => closedBuild(args),
    "closed-record": () => closedRecord(args),
  };
  const chosen = Object.hasOwn(commands, command ?? "") ? commands[command] : null;
  (chosen
    ? chosen()
    : Promise.reject(
        new Error("Commands: push, before-build, after-build, closed-build, closed-record"),
      )
  ).catch((error) => {
    console.error(`\nStopped. ${error.message}`);
    process.exitCode = 1;
  });
}

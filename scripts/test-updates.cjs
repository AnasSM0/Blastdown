#!/usr/bin/env node
/* Test builds that update over the air: the two guards and the push.
 *
 *   node scripts/test-updates.cjs push [--note "what changed"]
 *   node scripts/test-updates.cjs before-build    (called by the build script)
 *   node scripts/test-updates.cjs after-build     (called by the build script)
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

const ROOT = path.resolve(__dirname, "..");
const INSTALLED_BUILD_FILE = path.join(__dirname, "test-update-build.json");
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
function checkPush({ installed, runtimeVersion, parts }) {
  if (!installed) {
    throw new Error(
      "No test build is recorded in scripts/test-update-build.json. Build one first.",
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
function checkBuild({ installed, runtimeVersion, parts }) {
  if (!installed || runtimeVersion !== installed.runtimeVersion) return;
  const changed = changedParts(installed.parts, parts);
  if (changed.length === 0) return;
  throw new Error(
    `Phone-level parts differ from build ${installed.versionCode}, which also has runtime version ${runtimeVersion}:\n${list(changed)}\nGive this build a new runtimeVersion in src/config/testUpdates.json and in android/app/src/main/res/values/strings.xml.`,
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

/** Every phone-level part of this tree and its hash. */
async function phoneLevelParts() {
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
  return { ...parts, ...folderHashes(ROOT, "android") };
}

// --- Push -----------------------------------------------------------------

function checkNote(note) {
  if (!note || /[\r\n]/.test(note) || note.length > NOTE_LIMIT) {
    throw new Error(`The note must be one line of 1 to ${NOTE_LIMIT} characters.`);
  }
  return note;
}

function readPushArgs(args) {
  if (args.length === 0) return { note: null };
  if (args.length !== 2 || args[0] !== "--note" || args[1].startsWith("--")) {
    throw new Error(
      'Usage: node scripts/test-updates.cjs push [--note "what changed"]\nIt publishes to the test channel only and takes no other option.',
    );
  }
  return { note: checkNote(args[1]) };
}

function checkTree(status) {
  if (status.trim() === "") return;
  throw new Error(`Commit or remove these changes first:\n${status.trimEnd()}`);
}

function updateArgs({ note, inputDir }) {
  return [
    "update",
    "--channel",
    TEST_UPDATES.channel,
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
function testBuildEnvironment(current, note) {
  const kept = Object.entries(current).filter(
    ([name]) => !/^(EXPO_PUBLIC_|ADMOB_|BLASTDOWN_)/i.test(name),
  );
  return {
    ...Object.fromEntries(kept),
    ...TEST_BUILD_ENV,
    NODE_ENV: "production",
    CI: "1",
    EXPO_NO_DOTENV: "1",
    EXPO_NO_TELEMETRY: "1",
    ...(note ? { BLASTDOWN_TEST_UPDATE_NOTE: note } : {}),
  };
}

function enterTestBuildEnvironment() {
  const env = testBuildEnvironment(process.env);
  for (const name of Object.keys(process.env)) if (!(name in env)) delete process.env[name];
  Object.assign(process.env, env);
}

function readConfig() {
  const { getConfig } = require("expo/config");
  return getConfig(ROOT, { isPublicConfig: true, skipSDKVersionRequirement: true }).exp;
}

function readInstalledBuild() {
  if (!fs.existsSync(INSTALLED_BUILD_FILE)) return null;
  return JSON.parse(fs.readFileSync(INSTALLED_BUILD_FILE, "utf8"));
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
  const { note: givenNote } = readPushArgs(args);
  enterTestBuildEnvironment();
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
  const installed = readInstalledBuild();
  checkPush({ installed, runtimeVersion: config.runtimeVersion, parts: await phoneLevelParts() });

  const env = testBuildEnvironment(process.env, note);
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
    [npx, "--yes", `eas-cli@${version}`, ...updateArgs({ note, inputDir: EXPORT_DIR })],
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
      `Pushed to the ${TEST_UPDATES.channel} channel, for installed build ${installed.versionCode} (${config.runtimeVersion}).`,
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

module.exports = {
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
  };
  const chosen = Object.hasOwn(commands, command ?? "") ? commands[command] : null;
  (chosen
    ? chosen()
    : Promise.reject(new Error("Commands: push, before-build, after-build"))
  ).catch((error) => {
    console.error(`\nStopped. ${error.message}`);
    process.exitCode = 1;
  });
}

/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs") as {
  mkdtempSync: (prefix: string) => string;
  mkdirSync: (path: string, options: { recursive: boolean }) => void;
  writeFileSync: (path: string, text: string) => void;
  rmSync: (path: string, options: { recursive: boolean; force: boolean }) => void;
};
const os = require("os") as { tmpdir: () => string };
const nodePath = require("path") as { join: (...parts: string[]) => string };

type Parts = Record<string, string>;
type InstalledBuild = { versionCode: number; runtimeVersion: string; parts: Parts };
const tool = require("../../scripts/test-updates.cjs") as {
  checkPush: (input: {
    installed: InstalledBuild | null;
    runtimeVersion: string;
    parts: Parts;
  }) => void;
  checkBuild: (input: {
    installed: InstalledBuild | null;
    runtimeVersion: string;
    parts: Parts;
  }) => void;
  readPushArgs: (args: string[]) => { note: string | null; track: string };
  checkTree: (status: string) => void;
  updateArgs: (input: { note: string; inputDir: string }) => string[];
  testBuildEnvironment: (current: Record<string, string>, note?: string) => Record<string, string>;
  androidProblems: (input: { manifest: string; strings: string; config: object }) => string[];
  folderHashes: (root: string, folder: string) => Parts;
  readServed: (contentType: string, body: string) => object;
  mainFileRequest: (
    contentType: string,
    body: string,
    previousId: string | null,
  ) => { url: string; headers: Record<string, string> };
  checkServed: (manifest: object, expected: { note: string; runtimeVersion: string }) => void;
};
/* eslint-enable @typescript-eslint/no-require-imports */

const PARTS: Parts = {
  "node_modules/expo-audio/android": "a1",
  "android/app/src/main/AndroidManifest.xml": "b1",
};
const INSTALLED: InstalledBuild = { versionCode: 33, runtimeVersion: "test-33", parts: PARTS };

describe("the push guard", () => {
  it("passes when the phone-level parts are the installed build's", () => {
    expect(() =>
      tool.checkPush({ installed: INSTALLED, runtimeVersion: "test-33", parts: { ...PARTS } }),
    ).not.toThrow();
  });

  it.each([
    ["changed", { ...PARTS, "android/app/src/main/AndroidManifest.xml": "b2" }, "AndroidManifest"],
    ["added", { ...PARTS, "node_modules/expo-camera/android": "c1" }, "expo-camera"],
    ["removed", { "android/app/src/main/AndroidManifest.xml": "b1" }, "expo-audio"],
  ])("refuses a %s part, names it and says a new file is needed", (_name, parts, named) => {
    const push = () => tool.checkPush({ installed: INSTALLED, runtimeVersion: "test-33", parts });
    expect(push).toThrow(named);
    expect(push).toThrow(/needs a new build/);
  });

  it("refuses when the runtime version is not the installed build's", () => {
    expect(() =>
      tool.checkPush({ installed: INSTALLED, runtimeVersion: "test-34", parts: PARTS }),
    ).toThrow(/test-34.*test-33/);
  });

  it("refuses when no build has been recorded", () => {
    expect(() =>
      tool.checkPush({ installed: null, runtimeVersion: "test-33", parts: PARTS }),
    ).toThrow(/No test build is recorded/);
  });
});

describe("the build guard", () => {
  const changed = { ...PARTS, "modules/candy-stage/android": "d1" };

  it("refuses changed phone-level parts under the old runtime version", () => {
    expect(() =>
      tool.checkBuild({ installed: INSTALLED, runtimeVersion: "test-33", parts: changed }),
    ).toThrow(/runtimeVersion/);
  });

  it("passes with a new runtime version, with nothing changed, and for a first build", () => {
    const builds = [
      { installed: INSTALLED, runtimeVersion: "test-34", parts: changed },
      { installed: INSTALLED, runtimeVersion: "test-33", parts: PARTS },
      { installed: null, runtimeVersion: "test-33", parts: PARTS },
    ];
    for (const build of builds) expect(() => tool.checkBuild(build)).not.toThrow();
  });
});

describe("the push command", () => {
  // Since the closed test's track (2027-01-01) it also says which track: the
  // test one unless --track closed is given (closedTrackUpdates.test.ts).
  it("takes a note and nothing else, for the test track", () => {
    expect(tool.readPushArgs([])).toEqual({ note: null, track: "test" });
    expect(tool.readPushArgs(["--note", "emulator check 1"])).toEqual({
      note: "emulator check 1",
      track: "test",
    });
  });

  it.each([
    [["--channel", "production"]],
    [["--channel=production"]],
    [["--branch", "main"]],
    [["--note", "fine", "--channel", "production"]],
    [["production"]],
    [["--note"]],
    [["--note", "--channel"]],
    [["--note", ""]],
    [["--note", "two\nlines"]],
    [["--note", "x".repeat(121)]],
  ])("refuses %j", (args) => {
    expect(() => tool.readPushArgs(args)).toThrow();
  });

  it("publishes Android to the test channel only, from the files it exported itself", () => {
    const args = tool.updateArgs({ note: "emulator check 1", inputDir: "out" });
    expect(args.filter((arg) => arg.startsWith("--channel"))).toEqual(["--channel"]);
    expect(args[args.indexOf("--channel") + 1]).toBe("test");
    expect(args[args.indexOf("--platform") + 1]).toBe("android");
    expect(args[args.indexOf("--message") + 1]).toBe("emulator check 1");
    expect(args[args.indexOf("--input-dir") + 1]).toBe("out");
    expect(args).toContain("--skip-bundler");
    expect(args).toContain("--non-interactive");
    expect(args.join(" ")).not.toMatch(/--branch|--auto|production/);
  });

  it("refuses a tree with changes and lists them", () => {
    expect(() => tool.checkTree("")).not.toThrow();
    expect(() => tool.checkTree(" M src/config/daily.ts\n?? src/new.ts\n")).toThrow(/src\/new\.ts/);
  });
});

describe("the environment a push is exported with", () => {
  it("is the test build's, whatever the shell holds", () => {
    const env = tool.testBuildEnvironment({
      PATH: "kept",
      EXPO_PUBLIC_APP_ENV: "production",
      EXPO_PUBLIC_CINEMATIC_BOARD: "1",
      EXPO_PUBLIC_OTHER: "x",
      ADMOB_ANDROID_APP_ID: "ca-app-pub-1111111111111111~2222222222",
      BLASTDOWN_TEST_UPDATE_NOTE: "stale",
    });
    expect(env).toMatchObject({
      PATH: "kept",
      EXPO_PUBLIC_APP_ENV: "preview",
      EXPO_PUBLIC_CINEMATIC_BOARD: "0",
      BLASTDOWN_BUILD_PLATFORM: "android",
      EXPO_NO_DOTENV: "1",
    });
    for (const name of [
      "EXPO_PUBLIC_OTHER",
      "ADMOB_ANDROID_APP_ID",
      "BLASTDOWN_TEST_UPDATE_NOTE",
    ]) {
      expect(env).not.toHaveProperty(name);
    }
  });

  it("carries the note only when one is given", () => {
    expect(tool.testBuildEnvironment({}, "hello").BLASTDOWN_TEST_UPDATE_NOTE).toBe("hello");
  });
});

describe("the hand-kept android folder", () => {
  const config = {
    runtimeVersion: "test-33",
    updates: {
      enabled: true,
      url: "https://u.expo.dev/project",
      fallbackToCacheTimeout: 4000,
      requestHeaders: { "expo-channel-name": "test" },
    },
  };
  const meta = (name: string, value: string) =>
    `<meta-data android:name="expo.modules.updates.${name}" android:value="${value}"/>`;
  const good = {
    ENABLED: "true",
    EXPO_UPDATE_URL: "https://u.expo.dev/project",
    EXPO_UPDATES_CHECK_ON_LAUNCH: "ALWAYS",
    EXPO_UPDATES_LAUNCH_WAIT_MS: "4000",
    EXPO_RUNTIME_VERSION: "@string/expo_runtime_version",
    UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY: "{&quot;expo-channel-name&quot;:&quot;test&quot;}",
  };
  const manifest = (values: Record<string, string>) =>
    Object.entries(values)
      .map(([name, value]) => meta(name, value))
      .join("\n");
  const strings = '<string name="expo_runtime_version">test-33</string>';

  it("agrees with the app configuration", () => {
    expect(tool.androidProblems({ manifest: manifest(good), strings, config })).toEqual([]);
  });

  it.each([
    ["ENABLED", "false"],
    ["EXPO_UPDATES_LAUNCH_WAIT_MS", "0"],
    ["EXPO_UPDATE_URL", "https://u.expo.dev/other"],
    ["UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY", "{&quot;expo-channel-name&quot;:&quot;x&quot;}"],
  ])("reports a wrong %s", (name, value) => {
    const problems = tool.androidProblems({
      manifest: manifest({ ...good, [name]: value }),
      strings,
      config,
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(name);
  });

  it("reports a missing entry and another runtime version", () => {
    const { ENABLED: _dropped, ...rest } = good;
    const problems = tool.androidProblems({
      manifest: manifest(rest),
      strings: strings.replace("33", "32"),
      config,
    });
    expect(problems.join("\n")).toContain("ENABLED");
    expect(problems.join("\n")).toContain("test-32");
  });

  it("is hashed file by file, without what a build leaves behind", () => {
    const root = fs.mkdtempSync(nodePath.join(os.tmpdir(), "bd-android-"));
    try {
      const write = (path: string, text: string) => {
        const full = nodePath.join(root, "android", ...path.split("/"));
        fs.mkdirSync(nodePath.join(full, ".."), { recursive: true });
        fs.writeFileSync(full, text);
      };
      write("app/build.gradle", "versionCode 33");
      write("app/src/main/AndroidManifest.xml", "<manifest/>");
      const before = tool.folderHashes(root, "android");
      expect(Object.keys(before)).toEqual([
        "android/app/build.gradle",
        "android/app/src/main/AndroidManifest.xml",
      ]);

      for (const left of [
        "app/build/x",
        "build/x",
        ".gradle/x",
        "app/.cxx/x",
        "local.properties",
      ]) {
        write(left, "leftover");
      }
      expect(tool.folderHashes(root, "android")).toEqual(before);

      write("app/src/main/AndroidManifest.xml", "<manifest><uses-permission/></manifest>");
      const after = tool.folderHashes(root, "android");
      expect(after["android/app/build.gradle"]).toBe(before["android/app/build.gradle"]);
      expect(after).not.toEqual(before);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("what the server hands a phone after a push", () => {
  const served = {
    runtimeVersion: "test-33",
    extra: { expoClient: { extra: { appEnv: "preview", testUpdateNote: "emulator check 1" } } },
  };
  const expected = { note: "emulator check 1", runtimeVersion: "test-33" };

  const answer = (name: string, json: object, extensions: object = {}) =>
    [
      "--b-1",
      `Content-Disposition: form-data; name="${name}"`,
      "Content-Type: application/json",
      "",
      JSON.stringify(json),
      "--b-1",
      'Content-Disposition: form-data; name="extensions"',
      "Content-Type: application/json",
      "",
      JSON.stringify(extensions),
      "--b-1--",
      "",
    ].join("\r\n");

  it("is read out of the server's multipart answer", () => {
    const type = "multipart/mixed; boundary=b-1";
    expect(tool.readServed(type, answer("manifest", served))).toEqual(served);
    expect(() => tool.readServed(type, answer("directive", { type: "noUpdateAvailable" }))).toThrow(
      /no version/,
    );
  });

  it("says how a phone on the version before fetches its main file", () => {
    const withFile = {
      ...served,
      id: "new",
      launchAsset: { key: "main", url: "https://assets.test/main" },
    };
    const extensions = { assetRequestHeaders: { main: { authorization: "pass" } } };
    const type = "multipart/mixed; boundary=b-1";
    const body = answer("manifest", withFile, extensions);
    expect(tool.mainFileRequest(type, body, "old")).toEqual({
      url: "https://assets.test/main",
      headers: {
        authorization: "pass",
        "accept-encoding": "gzip",
        "a-im": "bsdiff",
        "expo-requested-update-id": "new",
        "expo-current-update-id": "old",
      },
    });
    expect(tool.mainFileRequest(type, body, null).headers).not.toHaveProperty(
      "expo-current-update-id",
    );
  });

  it("is the pushed test version", () => {
    expect(() => tool.checkServed(served, expected)).not.toThrow();
  });

  it("is not accepted from another environment, runtime version or push", () => {
    const withExtra = (extra: object) => ({ ...served, extra: { expoClient: { extra } } });
    expect(() =>
      tool.checkServed(
        withExtra({ appEnv: "production", testUpdateNote: expected.note }),
        expected,
      ),
    ).toThrow(/production/);
    expect(() =>
      tool.checkServed(withExtra({ appEnv: "preview", testUpdateNote: "older" }), expected),
    ).toThrow(/older/);
    expect(() => tool.checkServed({ ...served, runtimeVersion: "test-32" }, expected)).toThrow(
      /test-32/,
    );
  });
});

/* eslint-disable @typescript-eslint/no-require-imports */
import type { ExpoConfig } from "expo/config";

import testBuildEnv from "../../scripts/test-build-env.json";
import closedTestUpdates from "../../src/config/closedTestUpdates.json";
import testUpdates from "../../src/config/testUpdates.json";

const ENV_NAMES = [
  "EXPO_PUBLIC_APP_ENV",
  "BLASTDOWN_BUILD_PLATFORM",
  "BLASTDOWN_TEST_UPDATE_NOTE",
  "BLASTDOWN_UPDATE_TRACK",
  "ADMOB_ANDROID_APP_ID",
  "ADMOB_IOS_APP_ID",
] as const;

function loadConfig(environment: Record<string, string>): ExpoConfig {
  for (const name of ENV_NAMES) delete process.env[name];
  Object.assign(process.env, environment);
  jest.resetModules();
  return (require("../../app.config") as { default: ExpoConfig }).default;
}

const PRODUCTION = {
  EXPO_PUBLIC_APP_ENV: "production",
  BLASTDOWN_BUILD_PLATFORM: "android",
  ADMOB_ANDROID_APP_ID: "ca-app-pub-1111111111111111~2222222222",
};

describe("updates over the air", () => {
  afterEach(() => {
    for (const name of ENV_NAMES) delete process.env[name];
    jest.resetModules();
  });

  it("a test build checks the test channel at launch and waits at most 4 seconds", () => {
    const config = loadConfig({ EXPO_PUBLIC_APP_ENV: "preview" });
    expect(config.updates).toEqual({
      enabled: true,
      url: "https://u.expo.dev/12dff6d2-1121-40b4-bc34-e0b481285266",
      checkAutomatically: "ON_LOAD",
      fallbackToCacheTimeout: testUpdates.launchWaitMs,
      requestHeaders: { "expo-channel-name": "test" },
    });
    expect(testUpdates.launchWaitMs).toBeGreaterThan(0);
    expect(testUpdates.launchWaitMs).toBeLessThanOrEqual(4000);
  });

  it("a test build carries a runtime version written by hand, not a policy", () => {
    const config = loadConfig({ EXPO_PUBLIC_APP_ENV: "preview" });
    expect(config.runtimeVersion).toBe(testUpdates.runtimeVersion);
    expect(config.android?.runtimeVersion).toBeUndefined();
    expect(testUpdates.runtimeVersion).toMatch(/^test-\d+$/);
  });

  it.each([
    ["production", PRODUCTION],
    ["development", { EXPO_PUBLIC_APP_ENV: "development" }],
    ["unset", {}],
    // An unknown name is refused outright since playtest finding F2
    // (adMobProductionConfig.test.ts), so it has no config to check here.
  ])("the %s environment has updates off and names no server or channel", (_name, environment) => {
    const config = loadConfig(environment);
    expect(config.updates).toEqual({ enabled: false });
    expect(config.runtimeVersion).toBeUndefined();
  });

  it("only a test build can carry a pushed version's note", () => {
    const note = { BLASTDOWN_TEST_UPDATE_NOTE: "emulator check 1" };
    expect(loadConfig({ EXPO_PUBLIC_APP_ENV: "preview", ...note }).extra?.testUpdateNote).toBe(
      "emulator check 1",
    );
    expect(loadConfig({ EXPO_PUBLIC_APP_ENV: "preview" }).extra).not.toHaveProperty(
      "testUpdateNote",
    );
    expect(loadConfig({ ...PRODUCTION, ...note }).extra).not.toHaveProperty("testUpdateNote");
  });

  it("the shared test-build environment is the preview one with the plain board", () => {
    expect(testBuildEnv).toEqual({
      EXPO_PUBLIC_APP_ENV: "preview",
      EXPO_PUBLIC_CINEMATIC_BOARD: "0",
      BLASTDOWN_BUILD_PLATFORM: "android",
    });
  });
});

// The Google Play closed test's own update track (planner add-on,
// 2027-01-01): the owner chose "own channel".
describe("the closed test's update track", () => {
  afterEach(() => {
    for (const name of ENV_NAMES) delete process.env[name];
    jest.resetModules();
  });

  it("a preview build on the closed track checks the closed channel with its own runtime", () => {
    const config = loadConfig({ EXPO_PUBLIC_APP_ENV: "preview", BLASTDOWN_UPDATE_TRACK: "closed" });
    expect(config.updates).toEqual({
      enabled: true,
      url: "https://u.expo.dev/12dff6d2-1121-40b4-bc34-e0b481285266",
      checkAutomatically: "ON_LOAD",
      fallbackToCacheTimeout: testUpdates.launchWaitMs,
      requestHeaders: { "expo-channel-name": "closed" },
    });
    expect(config.runtimeVersion).toBe("play-36");
    expect(closedTestUpdates).toEqual({
      channel: "closed",
      launchWaitMs: testUpdates.launchWaitMs,
      runtimeVersion: "play-36",
    });
  });

  it("is otherwise exactly a preview build", () => {
    const test = loadConfig({ EXPO_PUBLIC_APP_ENV: "preview" });
    const closed = loadConfig({ EXPO_PUBLIC_APP_ENV: "preview", BLASTDOWN_UPDATE_TRACK: "closed" });
    const { updates: _a, runtimeVersion: _b, plugins: testPlugins, ...testRest } = test;
    const { updates: _c, runtimeVersion: _d, plugins: closedPlugins, ...closedRest } = closed;
    expect(closedRest).toEqual(testRest);
    expect(closed.extra?.appEnv).toBe("preview");
    // The closed track may add its own build plugins; every test-build plugin is kept.
    expect(closedPlugins).toEqual(expect.arrayContaining(testPlugins ?? []));
  });

  it.each([
    ["another track name", { EXPO_PUBLIC_APP_ENV: "preview", BLASTDOWN_UPDATE_TRACK: "test" }],
    ["an empty track name", { EXPO_PUBLIC_APP_ENV: "preview", BLASTDOWN_UPDATE_TRACK: "" }],
    ["a production build", { ...PRODUCTION, BLASTDOWN_UPDATE_TRACK: "closed" }],
    [
      "a development build",
      { EXPO_PUBLIC_APP_ENV: "development", BLASTDOWN_UPDATE_TRACK: "closed" },
    ],
  ])("is refused with %s", (_name, environment) => {
    expect(() => loadConfig(environment)).toThrow(/BLASTDOWN_UPDATE_TRACK/);
  });

  it("leaves the test track exactly as it was when unset", () => {
    const config = loadConfig({ EXPO_PUBLIC_APP_ENV: "preview" });
    expect(config.runtimeVersion).toBe(testUpdates.runtimeVersion);
    expect(config.updates).toMatchObject({ requestHeaders: { "expo-channel-name": "test" } });
  });
});

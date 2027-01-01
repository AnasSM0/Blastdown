/* eslint-disable @typescript-eslint/no-require-imports */
import type { ExpoConfig } from "expo/config";

import testBuildEnv from "../../scripts/test-build-env.json";
import testUpdates from "../../src/config/testUpdates.json";

const ENV_NAMES = [
  "EXPO_PUBLIC_APP_ENV",
  "BLASTDOWN_BUILD_PLATFORM",
  "BLASTDOWN_TEST_UPDATE_NOTE",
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

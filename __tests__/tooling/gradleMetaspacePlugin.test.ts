/* eslint-disable @typescript-eslint/no-require-imports */
import type { ExpoConfig } from "expo/config";

/** The hand-kept android/gradle.properties gives Gradle 1024m of metaspace,
 *  because a build with the generated 512m dies in
 *  `:expo-updates:kspReleaseKotlin`. A cloud build makes android/ afresh, so
 *  the closed track's config carries it (planner add-on, 2027-01-01). */
const { setMetaspace } = require("../../plugins/withGradleMetaspace.js") as {
  setMetaspace: (
    items: { type: string; key?: string; value?: string }[],
  ) => { type: string; key?: string; value?: string }[];
};

function loadConfig(environment: Record<string, string>): ExpoConfig {
  for (const name of [
    "EXPO_PUBLIC_APP_ENV",
    "BLASTDOWN_UPDATE_TRACK",
    "BLASTDOWN_BUILD_PLATFORM",
  ]) {
    delete process.env[name];
  }
  Object.assign(process.env, environment);
  jest.resetModules();
  return (require("../../app.config") as { default: ExpoConfig }).default;
}

describe("the Gradle memory plugin", () => {
  afterEach(() => {
    for (const name of ["EXPO_PUBLIC_APP_ENV", "BLASTDOWN_UPDATE_TRACK"]) delete process.env[name];
    jest.resetModules();
  });

  it("raises the metaspace a prebuild writes to the hand-kept 1024m", () => {
    const items = setMetaspace([
      { type: "comment", value: "memory" },
      { type: "property", key: "org.gradle.jvmargs", value: "-Xmx2048m -XX:MaxMetaspaceSize=512m" },
      { type: "property", key: "android.useAndroidX", value: "true" },
    ]);
    expect(items).toEqual([
      { type: "comment", value: "memory" },
      {
        type: "property",
        key: "org.gradle.jvmargs",
        value: "-Xmx2048m -XX:MaxMetaspaceSize=1024m",
      },
      { type: "property", key: "android.useAndroidX", value: "true" },
    ]);
  });

  it("adds the setting when the arguments have none, and the arguments when missing", () => {
    expect(
      setMetaspace([{ type: "property", key: "org.gradle.jvmargs", value: "-Xmx2048m" }]),
    ).toEqual([
      {
        type: "property",
        key: "org.gradle.jvmargs",
        value: "-Xmx2048m -XX:MaxMetaspaceSize=1024m",
      },
    ]);
    expect(setMetaspace([])).toEqual([
      {
        type: "property",
        key: "org.gradle.jvmargs",
        value: "-Xmx2048m -XX:MaxMetaspaceSize=1024m",
      },
    ]);
  });

  it("is used by the closed track only, so the test track's config is unchanged", () => {
    const named = (config: ExpoConfig) =>
      (config.plugins ?? []).some(
        (entry) => (Array.isArray(entry) ? entry[0] : entry) === "./plugins/withGradleMetaspace",
      );
    expect(
      named(loadConfig({ EXPO_PUBLIC_APP_ENV: "preview", BLASTDOWN_UPDATE_TRACK: "closed" })),
    ).toBe(true);
    expect(named(loadConfig({ EXPO_PUBLIC_APP_ENV: "preview" }))).toBe(false);
  });
});

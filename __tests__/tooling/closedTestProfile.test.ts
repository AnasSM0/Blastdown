import eas from "../../eas.json";

/** The Google Play closed test's cloud build (planner add-on, 2027-01-01). */
describe("the closed-test build profile", () => {
  const profile = (eas.build as Record<string, Record<string, unknown>>)["closed-test"];

  it("makes an app bundle, counting its own build numbers, from the preview environment", () => {
    expect(profile).toMatchObject({
      autoIncrement: true,
      environment: "preview",
      channel: "closed",
      android: { buildType: "app-bundle" },
    });
  });

  it("is a preview build on the closed update track, like the test builds otherwise", () => {
    expect(profile.env).toEqual({
      EXPO_PUBLIC_APP_ENV: "preview",
      EXPO_PUBLIC_CINEMATIC_BOARD: "0",
      BLASTDOWN_BUILD_PLATFORM: "android",
      BLASTDOWN_UPDATE_TRACK: "closed",
      NPM_CONFIG_OMIT: "optional",
    });
  });

  it("has no submit entry: the owner uploads the file by hand", () => {
    expect(Object.keys(eas.submit)).not.toContain("closed-test");
  });
});

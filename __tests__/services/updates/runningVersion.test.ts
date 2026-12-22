import { versionLines } from "../../../src/ui/versionCopy";
import type { RunningVersion } from "../../../src/services/updates";

const mockUpdates = {
  __esModule: true,
  isEnabled: false,
  isEmbeddedLaunch: false,
  createdAt: null as Date | null,
};
const mockConstants = { expoConfig: { extra: {} as Record<string, unknown> } };
const mockApplication = { __esModule: true, nativeBuildVersion: "33" as string | null };
jest.mock("expo-updates", () => mockUpdates);
jest.mock("expo-constants", () => ({ __esModule: true, default: mockConstants }));
jest.mock("expo-application", () => mockApplication);

function read(): RunningVersion {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("../../../src/services/updates").readRunningVersion();
}

describe("the running version", () => {
  beforeEach(() => {
    Object.assign(mockUpdates, { isEnabled: true, isEmbeddedLaunch: true, createdAt: null });
    mockConstants.expoConfig.extra = {};
    mockApplication.nativeBuildVersion = "33";
  });

  it("with updates off is the build alone", () => {
    Object.assign(mockUpdates, { isEnabled: false, isEmbeddedLaunch: false });
    expect(read()).toEqual({ build: "33", source: "updates-off" });
  });

  it("without a pushed version is the build as it was installed", () => {
    // The library also gives the installed version a creation time; it is not
    // the time of a push.
    mockUpdates.createdAt = new Date(2026, 11, 23, 9, 0);
    expect(read()).toEqual({ build: "33", source: "installed" });
  });

  it("with a pushed version has its time and note", () => {
    const publishedAt = new Date(2026, 11, 23, 14, 5);
    Object.assign(mockUpdates, { isEmbeddedLaunch: false, createdAt: publishedAt });
    mockConstants.expoConfig.extra = { testUpdateNote: "emulator check 1" };
    expect(read()).toEqual({
      build: "33",
      source: "pushed",
      publishedAt,
      note: "emulator check 1",
    });
  });

  it("does without a missing time, note or build number", () => {
    Object.assign(mockUpdates, { isEmbeddedLaunch: false });
    mockConstants.expoConfig.extra = { testUpdateNote: 7 };
    mockApplication.nativeBuildVersion = null;
    expect(read()).toEqual({ build: null, source: "pushed", publishedAt: null, note: null });
  });
});

describe("the version line's words", () => {
  it("names the build alone when updates are off", () => {
    expect(versionLines({ build: "33", source: "updates-off" })).toEqual(["Build 33"]);
  });

  it("says when nothing has been pushed to it", () => {
    expect(versionLines({ build: "33", source: "installed" })).toEqual([
      "Build 33",
      "As installed, no update yet",
    ]);
  });

  it("gives a pushed version's date, time and note", () => {
    expect(
      versionLines({
        build: "33",
        source: "pushed",
        publishedAt: new Date(2026, 11, 3, 9, 5),
        note: "emulator check 1",
      }),
    ).toEqual(["Build 33", "Updated 3 Dec 2026, 09:05", "emulator check 1"]);
  });

  it("leaves out what it does not know", () => {
    expect(versionLines({ build: null, source: "pushed", publishedAt: null, note: null })).toEqual([
      "Build unknown",
      "Updated",
    ]);
  });
});

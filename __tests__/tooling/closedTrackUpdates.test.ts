/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * The guards for the Google Play closed test's build and its update channel
 * (planner add-on, 2027-01-01). Nothing here builds or pushes: only the checks
 * and the commands the script would run are tested.
 */
type Parts = Record<string, string>;
type Track = "test" | "closed";
type Record_ = { versionCode: number; runtimeVersion: string; commit: string; parts: Parts };
const tool = require("../../scripts/test-updates.cjs") as {
  readPushArgs: (args: string[]) => { note: string | null; track: Track };
  updateArgs: (input: { note: string; inputDir: string; track?: Track }) => string[];
  testBuildEnvironment: (
    current: Record<string, string>,
    note?: string,
    track?: Track,
  ) => Record<string, string>;
  checkPush: (input: {
    installed: Record_ | null;
    runtimeVersion: string;
    parts: Parts;
    track?: Track;
  }) => void;
  closedBuildArgs: () => string[];
  readBuildArgs: (args: string[]) => { run: boolean };
  readRecordArgs: (args: string[]) => { versionCode: number; commit: string };
  closedBuildRecord: (input: {
    versionCode: number;
    commit: string;
    head: string;
    runtimeVersion: string;
    parts: Parts;
    previous?: Record_ | null;
  }) => Record_;
  checkBuild: (input: {
    installed: Record_ | null;
    runtimeVersion: string;
    parts: Parts;
    track?: Track;
  }) => void;
  checkServed: (manifest: object, expected: { note: string; runtimeVersion: string }) => void;
};
/* eslint-enable @typescript-eslint/no-require-imports */

const PARTS: Parts = { expoConfig: "c1", "node_modules/expo-updates/android": "u1" };
const RECORDED: Record_ = {
  versionCode: 36,
  runtimeVersion: "play-36",
  commit: "abc1234",
  parts: PARTS,
};

describe("the push command's track", () => {
  it("is the test track without --track, and closed only when asked", () => {
    expect(tool.readPushArgs([])).toEqual({ note: null, track: "test" });
    expect(tool.readPushArgs(["--note", "fix"])).toEqual({ note: "fix", track: "test" });
    expect(tool.readPushArgs(["--track", "closed"])).toEqual({ note: null, track: "closed" });
    expect(tool.readPushArgs(["--track", "closed", "--note", "fix"])).toEqual({
      note: "fix",
      track: "closed",
    });
    expect(tool.readPushArgs(["--note", "fix", "--track", "closed"])).toEqual({
      note: "fix",
      track: "closed",
    });
  });

  it.each([
    [["--track", "test"]],
    [["--track", "production"]],
    [["--track"]],
    [["--track", "closed", "--track", "closed"]],
    [["--track", "closed", "--channel", "test"]],
    [["--track=closed"]],
  ])("refuses %j", (args) => {
    expect(() => tool.readPushArgs(args)).toThrow();
  });

  it("sends one export to one channel only", () => {
    for (const [track, channel] of [
      ["test", "test"],
      ["closed", "closed"],
    ] as const) {
      const args = tool.updateArgs({ note: "n", inputDir: "out", track });
      expect(args.filter((arg) => arg === "--channel")).toHaveLength(1);
      expect(args[args.indexOf("--channel") + 1]).toBe(channel);
    }
    const plain = tool.updateArgs({ note: "n", inputDir: "out" });
    expect(plain[plain.indexOf("--channel") + 1]).toBe("test");
  });

  it("exports the closed track's environment only for the closed track", () => {
    const shell = { PATH: "kept", BLASTDOWN_UPDATE_TRACK: "closed" };
    expect(tool.testBuildEnvironment(shell)).not.toHaveProperty("BLASTDOWN_UPDATE_TRACK");
    expect(tool.testBuildEnvironment(shell, undefined, "closed")).toMatchObject({
      EXPO_PUBLIC_APP_ENV: "preview",
      BLASTDOWN_UPDATE_TRACK: "closed",
      PATH: "kept",
    });
  });
});

describe("the closed-track push guard", () => {
  it("passes when the runtime and parts are the recorded closed-test build's", () => {
    expect(() =>
      tool.checkPush({
        installed: RECORDED,
        runtimeVersion: "play-36",
        parts: PARTS,
        track: "closed",
      }),
    ).not.toThrow();
  });

  it("refuses other phone-level parts", () => {
    expect(() =>
      tool.checkPush({
        installed: RECORDED,
        runtimeVersion: "play-36",
        parts: { ...PARTS, expoConfig: "c2" },
        track: "closed",
      }),
    ).toThrow(/expoConfig/);
  });

  it("refuses another runtime version", () => {
    expect(() =>
      tool.checkPush({
        installed: RECORDED,
        runtimeVersion: "test-35",
        parts: PARTS,
        track: "closed",
      }),
    ).toThrow(/play-36/);
  });

  it("refuses when no closed-test build has been recorded", () => {
    expect(() =>
      tool.checkPush({ installed: null, runtimeVersion: "play-36", parts: PARTS, track: "closed" }),
    ).toThrow(/closed-test-build\.json/);
  });

  it("checks what the server hands out for the closed runtime", () => {
    const manifest = {
      runtimeVersion: "play-36",
      extra: { expoClient: { extra: { appEnv: "preview", testUpdateNote: "fix" } } },
    };
    expect(() =>
      tool.checkServed(manifest, { note: "fix", runtimeVersion: "play-36" }),
    ).not.toThrow();
    expect(() => tool.checkServed(manifest, { note: "fix", runtimeVersion: "test-35" })).toThrow();
  });
});

describe("the closed-test cloud build", () => {
  it("runs the closed-test profile for Android, and only with --run", () => {
    expect(tool.closedBuildArgs()).toEqual([
      "build",
      "--profile",
      "closed-test",
      "--platform",
      "android",
    ]);
    expect(tool.readBuildArgs([])).toEqual({ run: false });
    expect(tool.readBuildArgs(["--run"])).toEqual({ run: true });
    expect(() => tool.readBuildArgs(["--profile", "production"])).toThrow();
  });

  it("records the build from the commit it was made from", () => {
    expect(tool.readRecordArgs(["--version-code", "36", "--commit", "abc1234"])).toEqual({
      versionCode: 36,
      commit: "abc1234",
    });
    expect(() => tool.readRecordArgs(["--version-code", "x", "--commit", "abc1234"])).toThrow();
    expect(() => tool.readRecordArgs(["--version-code", "36"])).toThrow();
    expect(
      tool.closedBuildRecord({
        versionCode: 36,
        commit: "abc1234",
        head: "abc1234def",
        runtimeVersion: "play-36",
        parts: PARTS,
      }),
    ).toEqual(RECORDED);
    expect(() =>
      tool.closedBuildRecord({
        versionCode: 36,
        commit: "abc1234",
        head: "fff0000aaa",
        runtimeVersion: "play-36",
        parts: PARTS,
      }),
    ).toThrow(/abc1234/);
    expect(() =>
      tool.closedBuildRecord({
        versionCode: 36,
        commit: "abc1234",
        head: "abc1234def",
        runtimeVersion: "test-35",
        parts: PARTS,
      }),
    ).toThrow(/play-36/);
  });

  // Independent review of 2027-01-01, Important 1: a second closed build must
  // not reuse the runtime version of an earlier one with other phone-level
  // parts, or a push for one would reach the other's phones.
  it("refuses a second closed build that reuses the runtime version with other parts", () => {
    const changed: Parts = { ...PARTS, "node_modules/expo-updates/android": "u2" };
    const record = { versionCode: 37, commit: "abc1234", head: "abc1234def" };
    expect(() =>
      tool.closedBuildRecord({
        ...record,
        runtimeVersion: "play-36",
        parts: changed,
        previous: RECORDED,
      }),
    ).toThrow(/closedTestUpdates\.json/);
    expect(() =>
      tool.checkBuild({
        installed: RECORDED,
        runtimeVersion: "play-36",
        parts: changed,
        track: "closed",
      }),
    ).toThrow(/closedTestUpdates\.json/);
    // The same parts (a build made again from the same commit) are fine.
    expect(
      tool.closedBuildRecord({
        ...record,
        runtimeVersion: "play-36",
        parts: PARTS,
        previous: RECORDED,
      }),
    ).toMatchObject({ versionCode: 37 });
  });
});

import { createInitialGameState } from "../../src/domain/game";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import { bestScoreFor, runId, settleRun } from "../../src/services/profile/settlement";
import {
  ACTIVE_RUN_SCHEMA_VERSION,
  defaultProfile,
  inspectActiveRun,
  parseProfile,
} from "../../src/services/storage/schemas";

const NOW = 1_797_500_000_000;

/** A run exactly as the build before V2 saved it: no fuse flags, no numbered
 *  cell, no combo window. The vertical piece has lost its top cell. */
function classicRun(schemaVersion: number, change: Record<string, unknown> = {}): string {
  const grid: GridCell[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
  grid[4][2] = { kind: "timed", pieceInstanceId: "piece-1", colorId: "cyan" };
  grid[5][2] = { kind: "timed", pieceInstanceId: "piece-1", colorId: "cyan" };
  return JSON.stringify({
    schemaVersion,
    seq: 4,
    savedAt: NOW,
    state: {
      version: 1,
      seed: "classic",
      rngState: 12345,
      turn: 2,
      grid,
      hand: [{ handId: "hand-0-2", shapeId: "single", colorId: "amber" }],
      activeTimers: {
        "piece-1": {
          id: "piece-1",
          shapeId: "line3v",
          remainingTurns: 5,
          placedOnTurn: 1,
          colorId: "cyan",
        },
      },
      score: 900,
      combo: 1,
      bestCombo: 2,
      linesCleared: 1,
      piecesPlaced: 2,
      piecesDefused: 0,
      explosions: 0,
      rubbleCleared: 0,
      freezeTurnsRemaining: 0,
      rewardedFreezeUses: 0,
      rewardedDefuseUses: 0,
      reviveUsed: false,
      handRefills: 1,
      status: "playing",
      startedAt: NOW,
      lastUpdatedAt: NOW,
      ...change,
    },
  });
}

function endedRun(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createInitialGameState("ended", NOW),
    status: "gameOver",
    score: 3000,
    turn: 20,
    piecesPlaced: 20,
    ...overrides,
  };
}

describe("runs saved before V2", () => {
  it.each([1, 2])("resumes a schema %i run with every piece still fused", (schemaVersion) => {
    const result = inspectActiveRun(classicRun(schemaVersion));
    expect(result).toMatchObject({
      kind: "valid",
      migratedFrom: schemaVersion,
      value: {
        schemaVersion: ACTIVE_RUN_SCHEMA_VERSION,
        state: {
          version: 2,
          score: 900,
          combo: 1,
          placementsSinceClear: 0,
          startedOnClassicRules: true,
          hand: [{ handId: "hand-0-2", live: true }],
          activeTimers: { "piece-1": { remainingTurns: 5, core: { row: 4, column: 2 } } },
        },
      },
    });
  });

  it("still rejects a damaged old run instead of repairing it", () => {
    expect(inspectActiveRun(classicRun(2, { grid: "gone" }))).toEqual({
      kind: "invalid",
      reason: "invalid_game_state",
    });
    expect(inspectActiveRun(classicRun(2, { hand: null, activeTimers: [] }))).toEqual({
      kind: "invalid",
      reason: "invalid_game_state",
    });
  });
});

describe("current saved runs", () => {
  const save = (state: unknown) =>
    inspectActiveRun(
      JSON.stringify({ schemaVersion: ACTIVE_RUN_SCHEMA_VERSION, seq: 1, savedAt: NOW, state }),
    ).kind;

  it("round-trips a fresh run and rejects missing or impossible V2 fields", () => {
    const state = createInitialGameState("fresh", NOW);
    const timed = JSON.parse(classicRun(2)).state;
    const withCore = (core: unknown) => ({
      ...timed,
      version: 2,
      placementsSinceClear: 0,
      undo: null,
      undoUses: 0,
      hand: state.hand,
      activeTimers: { "piece-1": { ...timed.activeTimers["piece-1"], core } },
    });

    expect(save(state)).toBe("valid");
    expect(save({ ...state, placementsSinceClear: 3 })).toBe("invalid");
    expect(save({ ...state, placementsSinceClear: undefined })).toBe("invalid");
    expect(save({ ...state, startedOnClassicRules: false })).toBe("invalid");
    expect(save({ ...state, hand: [{ ...state.hand[0], live: undefined }] })).toBe("invalid");
    expect(save(withCore({ row: 5, column: 2 }))).toBe("valid");
    expect(save(withCore({ row: 0, column: 0 }))).toBe("invalid");
    expect(save(withCore({ row: 9, column: 0 }))).toBe("invalid");
    expect(save(withCore(undefined))).toBe("invalid");
  });
});

describe("best score across the rules change", () => {
  it.each([1, 2])("keeps a schema %i best as the classic best and restarts at zero", (version) => {
    const profile = parseProfile(
      JSON.stringify({ schemaVersion: version, bestScore: 4200, totalRuns: 12 }),
      NOW,
    );
    expect(profile).toMatchObject({
      schemaVersion: 3,
      bestScore: 0,
      classicBestScore: 4200,
      totalRuns: 12,
      lastSettledRunId: null,
    });
  });

  it("reads a current profile back unchanged", () => {
    const profile = {
      ...defaultProfile(NOW),
      bestScore: 700,
      classicBestScore: 4200,
      lastSettledRunId: "seed:1",
    };
    expect(parseProfile(JSON.stringify(profile), NOW + 5)).toEqual(profile);
  });

  it("settles an old-rules run into the classic best only", () => {
    const profile = { ...defaultProfile(NOW), bestScore: 500, classicBestScore: 1000 };
    const classic = endedRun({ startedOnClassicRules: true });
    expect(bestScoreFor(profile, classic)).toBe(1000);
    expect(bestScoreFor(profile, endedRun())).toBe(500);
    expect(settleRun(profile, classic, NOW).profile).toMatchObject({
      bestScore: 500,
      classicBestScore: 3000,
    });
    expect(settleRun(profile, endedRun(), NOW).profile).toMatchObject({
      bestScore: 3000,
      classicBestScore: 1000,
    });
  });

  it("changes nothing when the same run is settled again", () => {
    const run = endedRun();
    const once = settleRun(defaultProfile(NOW), run, NOW).profile;
    expect(once).toMatchObject({ totalRuns: 1, lastSettledRunId: runId(run) });
    expect(settleRun(once, run, NOW + 9).profile).toEqual(once);
  });
});

import { applyRevive, createInitialGameState } from "../../src/domain/game";
import { CONTINUE_NOW, endedRunWithFuses } from "../fixtures/continueBoards";
import {
  ACTIVE_RUN_SCHEMA_VERSION,
  PROFILE_SCHEMA_VERSION,
  SETTINGS_SCHEMA_VERSION,
  defaultProfile,
  defaultSettings,
  isValidGameState,
  parseActiveRun,
  parseProfile,
  parseSettings,
  type PersistedActiveRun,
} from "../../src/services/storage/schemas";

const NOW = 1_752_800_000_000;

function validEnvelope(): PersistedActiveRun {
  return {
    schemaVersion: ACTIVE_RUN_SCHEMA_VERSION,
    seq: 3,
    savedAt: NOW,
    state: createInitialGameState("persist-seed", NOW),
  };
}

function envelopeWithTimedPiece(): PersistedActiveRun {
  const envelope = validEnvelope();
  return {
    ...envelope,
    state: {
      ...envelope.state,
      turn: 1,
      piecesPlaced: 1,
      grid: envelope.state.grid.map((row, rowIndex) =>
        row.map((cell, columnIndex) =>
          rowIndex === 0 && columnIndex === 0
            ? {
                kind: "timed" as const,
                pieceInstanceId: "piece-1",
                colorId: "cyan",
              }
            : cell,
        ),
      ),
      activeTimers: {
        "piece-1": {
          id: "piece-1",
          shapeId: "single",
          remainingTurns: 7,
          placedOnTurn: 1,
          colorId: "cyan",
          core: { row: 0, column: 0 },
        },
      },
    },
  };
}

describe("parseActiveRun", () => {
  it("a run saved right after a continue that cut a fuse piece is a valid active run", () => {
    const continued = applyRevive(endedRunWithFuses(), CONTINUE_NOW + 60_000);
    expect(continued.ok).toBe(true);

    expect(isValidGameState(continued.state)).toBe(true);
    const parsed = parseActiveRun(JSON.stringify({ ...validEnvelope(), state: continued.state }));
    expect(parsed?.state).toEqual(continued.state);
  });

  it("round-trips a valid saved run", () => {
    const raw = JSON.stringify(validEnvelope());
    const parsed = parseActiveRun(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.seq).toBe(3);
    expect(parsed?.state.seed).toBe("persist-seed");
    expect(parsed?.state.rngState).toBe(validEnvelope().state.rngState);
  });

  it("returns null for missing, non-JSON, or non-object data", () => {
    expect(parseActiveRun(null)).toBeNull();
    expect(parseActiveRun("not json{")).toBeNull();
    expect(parseActiveRun("42")).toBeNull();
  });

  it("returns null for an unknown envelope schema version", () => {
    const bad = { ...validEnvelope(), schemaVersion: 999 };
    expect(parseActiveRun(JSON.stringify(bad))).toBeNull();
  });

  it("returns null for an incompatible GameState version", () => {
    const env = validEnvelope();
    const bad = { ...env, state: { ...env.state, version: 999 } };
    expect(parseActiveRun(JSON.stringify(bad))).toBeNull();
  });

  it("returns null when a load-bearing field is corrupt", () => {
    const env = validEnvelope();
    const bad = { ...env, state: { ...env.state, rngState: "nope" } };
    expect(parseActiveRun(JSON.stringify(bad))).toBeNull();
  });

  it.each([
    [
      "7x8",
      (envelope: PersistedActiveRun) => ({
        ...envelope,
        state: { ...envelope.state, grid: envelope.state.grid.slice(0, 7) },
      }),
    ],
    [
      "8x7",
      (envelope: PersistedActiveRun) => ({
        ...envelope,
        state: {
          ...envelope.state,
          grid: envelope.state.grid.map((row) => row.slice(0, 7)),
        },
      }),
    ],
  ])("rejects a malformed %s grid", (_label, mutate) => {
    expect(parseActiveRun(JSON.stringify(mutate(validEnvelope())))).toBeNull();
  });

  it.each([
    ["unknown kind", { kind: "portal" }],
    ["normal without color", { kind: "normal" }],
    ["unknown normal color", { kind: "normal", colorId: "gold" }],
    ["timed without piece id", { kind: "timed", colorId: "cyan" }],
    ["rubble without explosion id", { kind: "rubble" }],
  ])("rejects an invalid nested cell: %s", (_label, invalidCell) => {
    const envelope = validEnvelope();
    const grid = envelope.state.grid.map((row) => row.slice());
    grid[0][0] = invalidCell as (typeof grid)[number][number];
    expect(
      parseActiveRun(JSON.stringify({ ...envelope, state: { ...envelope.state, grid } })),
    ).toBeNull();
  });

  it.each([
    ["the three colours from before the Gloss look", ["cyan", "purple", "amber"]],
    ["all five colours", ["cyan", "purple", "amber", "green", "pink"]],
  ])("opens a saved run with %s unchanged", (_label, colorIds) => {
    const envelope = validEnvelope();
    const grid = envelope.state.grid.map((row) => row.slice());
    colorIds.forEach((colorId, column) => {
      grid[0][column] = { kind: "normal", colorId };
    });
    const hand = colorIds.slice(-3).map((colorId, index) => ({
      handId: `hand-0-${index}`,
      shapeId: "single",
      colorId,
      live: false,
    }));
    const restored = parseActiveRun(
      JSON.stringify({ ...envelope, state: { ...envelope.state, grid, hand } }),
    );
    expect(restored?.state.grid).toEqual(grid);
    expect(restored?.state.hand).toEqual(hand);
  });

  it.each([
    ["non-array", { invalid: true }],
    ["empty", []],
    ["too many pieces", [...validEnvelope().state.hand, ...validEnvelope().state.hand]],
    ["unknown shape", [{ handId: "h", shapeId: "missing", colorId: "cyan", live: true }]],
    ["unknown color", [{ handId: "h", shapeId: "single", colorId: "gold", live: true }]],
    [
      "duplicate hand ids",
      [
        { handId: "duplicate", shapeId: "single", colorId: "cyan", live: true },
        { handId: "duplicate", shapeId: "line2h", colorId: "amber", live: true },
      ],
    ],
  ])("rejects a malformed hand: %s", (_label, hand) => {
    const envelope = validEnvelope();
    expect(
      parseActiveRun(JSON.stringify({ ...envelope, state: { ...envelope.state, hand } })),
    ).toBeNull();
  });

  it.each([
    [
      "missing timer record",
      (envelope: PersistedActiveRun) => ({
        ...envelope,
        state: { ...envelope.state, activeTimers: {} },
      }),
    ],
    [
      "timer key/id mismatch",
      (envelope: PersistedActiveRun) => ({
        ...envelope,
        state: {
          ...envelope.state,
          activeTimers: {
            wrong: { ...envelope.state.activeTimers["piece-1"], id: "piece-1" },
          },
        },
      }),
    ],
    [
      "zero remaining turns",
      (envelope: PersistedActiveRun) => ({
        ...envelope,
        state: {
          ...envelope.state,
          activeTimers: {
            "piece-1": { ...envelope.state.activeTimers["piece-1"], remainingTurns: 0 },
          },
        },
      }),
    ],
    [
      "future placement turn",
      (envelope: PersistedActiveRun) => ({
        ...envelope,
        state: {
          ...envelope.state,
          activeTimers: {
            "piece-1": { ...envelope.state.activeTimers["piece-1"], placedOnTurn: 2 },
          },
        },
      }),
    ],
    [
      "unknown timer shape",
      (envelope: PersistedActiveRun) => ({
        ...envelope,
        state: {
          ...envelope.state,
          activeTimers: {
            "piece-1": { ...envelope.state.activeTimers["piece-1"], shapeId: "missing" },
          },
        },
      }),
    ],
  ])("rejects a malformed timer record: %s", (_label, mutate) => {
    expect(parseActiveRun(JSON.stringify(mutate(envelopeWithTimedPiece())))).toBeNull();
  });

  it("rejects broken timer/grid cross-references", () => {
    const envelope = envelopeWithTimedPiece();
    const mismatchedGrid = envelope.state.grid.map((row) => row.slice());
    mismatchedGrid[0][0] = {
      kind: "timed",
      pieceInstanceId: "piece-1",
      colorId: "amber",
    };
    expect(
      parseActiveRun(
        JSON.stringify({ ...envelope, state: { ...envelope.state, grid: mismatchedGrid } }),
      ),
    ).toBeNull();

    const orphanTimer = {
      ...envelope,
      state: {
        ...envelope.state,
        grid: validEnvelope().state.grid,
      },
    };
    expect(parseActiveRun(JSON.stringify(orphanTimer))).toBeNull();
  });

  it.each([
    ["negative score", { score: -1 }],
    ["non-finite score", { score: Number.POSITIVE_INFINITY }],
    ["fractional turn", { turn: 1.5 }],
    ["turn/counter mismatch", { turn: 2, piecesPlaced: 1 }],
    ["negative freeze", { freezeTurnsRemaining: -1 }],
    ["invalid rng state", { rngState: 2 ** 40 }],
    ["backwards timestamp with another fault", { lastUpdatedAt: NOW - 1, score: -1 }],
    ["invalid status", { status: "sleeping" }],
  ])("rejects invalid gameplay state values: %s", (_label, statePatch) => {
    const envelope = validEnvelope();
    expect(
      parseActiveRun(JSON.stringify({ ...envelope, state: { ...envelope.state, ...statePatch } })),
    ).toBeNull();
  });

  // Playtest finding F1 (2027-01-01): a clock set back to before the run's
  // start is the only fault here, so the run is repaired, not deleted.
  it("repairs a backwards timestamp that is the only fault", () => {
    const envelope = validEnvelope();
    const parsed = parseActiveRun(
      JSON.stringify({
        ...envelope,
        state: { ...envelope.state, startedAt: NOW, lastUpdatedAt: NOW - 1 },
      }),
    );
    expect(parsed?.state.lastUpdatedAt).toBe(NOW);
  });

  it("opens a run saved while a freeze still held two moves, and one with three freezes used", () => {
    const envelope = validEnvelope();
    const saved = (patch: object) =>
      parseActiveRun(JSON.stringify({ ...envelope, state: { ...envelope.state, ...patch } }));
    // A freeze used to hold two moves. A run saved mid-freeze must still open.
    expect(saved({ freezeTurnsRemaining: 2 })?.state.freezeTurnsRemaining).toBe(2);
    expect(saved({ freezeTurnsRemaining: 3 })).toBeNull();
    expect(saved({ rewardedFreezeUses: 3 })?.state.rewardedFreezeUses).toBe(3);
    expect(saved({ rewardedFreezeUses: 4 })).toBeNull();
  });

  it("opens a run saved at the old limits of 3 Freezes and 2 Defuses, and no more", () => {
    const envelope = validEnvelope();
    const saved = (patch: object) =>
      parseActiveRun(JSON.stringify({ ...envelope, state: { ...envelope.state, ...patch } }));
    const atLimit = saved({ rewardedFreezeUses: 3, rewardedDefuseUses: 2 });
    expect(atLimit?.state.rewardedFreezeUses).toBe(3);
    expect(atLimit?.state.rewardedDefuseUses).toBe(2);
    expect(saved({ rewardedFreezeUses: 4 })).toBeNull();
    expect(saved({ rewardedDefuseUses: 3 })).toBeNull();
    // One use saved means the free one is spent, not that one is still owed.
    expect(saved({ rewardedFreezeUses: 1 })?.state.rewardedFreezeUses).toBe(1);
  });

  it("keeps a first run's mark, rejects a damaged one, and opens a run saved without it", () => {
    const envelope = validEnvelope();
    const saved = (patch: object) =>
      parseActiveRun(JSON.stringify({ ...envelope, state: { ...envelope.state, ...patch } }));
    expect(saved({ firstRun: true })?.state.firstRun).toBe(true);
    expect(saved({ firstRun: false })).toBeNull();
    expect(saved({ firstRun: "yes" })).toBeNull();
    // The build 33 shape has no mark at all.
    expect("firstRun" in envelope.state).toBe(false);
    expect(saved({})?.state.firstRun).toBeUndefined();
  });

  it("migrates the supported v1 envelope deterministically and validates the result", () => {
    expect(ACTIVE_RUN_SCHEMA_VERSION).toBe(4);
    const current = validEnvelope();
    const legacy = {
      ...current,
      schemaVersion: 1,
      state: { ...current.state, version: 1, placementsSinceClear: undefined },
    };

    const first = parseActiveRun(JSON.stringify(legacy));
    const second = parseActiveRun(JSON.stringify(legacy));

    expect(first).toEqual(second);
    expect(first?.schemaVersion).toBe(ACTIVE_RUN_SCHEMA_VERSION);
    expect(first?.state).toEqual({
      ...current.state,
      hand: current.state.hand.map((piece) => ({ ...piece, live: true })),
      startedOnClassicRules: true,
    });
  });
});

describe("parseProfile", () => {
  it("round-trips a valid profile", () => {
    const profile = { ...defaultProfile(NOW), bestScore: 5000, bolts: 40, totalRuns: 3 };
    const parsed = parseProfile(JSON.stringify(profile), NOW);
    expect(parsed.bestScore).toBe(5000);
    expect(parsed.bolts).toBe(40);
    expect(parsed.totalRuns).toBe(3);
  });

  it("falls back to defaults on corrupt or wrong-version data", () => {
    expect(parseProfile("garbage{", NOW)).toEqual(defaultProfile(NOW));
    expect(parseProfile(null, NOW)).toEqual(defaultProfile(NOW));
    const oldSchema = { ...defaultProfile(NOW), schemaVersion: PROFILE_SCHEMA_VERSION + 1 };
    expect(parseProfile(JSON.stringify(oldSchema), NOW)).toEqual(defaultProfile(NOW));
  });

  it("keeps valid numeric fields and drops corrupt ones", () => {
    const partial = { ...defaultProfile(NOW), bestScore: 900, bolts: Number.NaN };
    const parsed = parseProfile(JSON.stringify(partial), NOW);
    expect(parsed.bestScore).toBe(900);
    expect(parsed.bolts).toBe(0); // NaN rejected, default kept
  });
});

describe("parseSettings", () => {
  it("round-trips valid settings", () => {
    const settings = { ...defaultSettings(), soundEnabled: false, themeId: "midnight" };
    const parsed = parseSettings(JSON.stringify(settings));
    expect(parsed.soundEnabled).toBe(false);
    expect(parsed.themeId).toBe("midnight");
  });

  it("falls back to defaults on corrupt or wrong-version data", () => {
    expect(parseSettings("nope")).toEqual(defaultSettings());
    const wrong = { ...defaultSettings(), schemaVersion: SETTINGS_SCHEMA_VERSION + 5 };
    expect(parseSettings(JSON.stringify(wrong))).toEqual(defaultSettings());
  });

  it("accepts a null reduced-motion override (follow OS)", () => {
    const settings = { ...defaultSettings(), reducedMotionOverride: null };
    expect(parseSettings(JSON.stringify(settings)).reducedMotionOverride).toBeNull();
  });
});

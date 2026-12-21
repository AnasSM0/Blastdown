import { DAILY_VERSIONS } from "../../../src/config/daily";
import { buildDailyCandidate } from "../../../src/domain/daily/dailyCandidate";
import { createDailyGameState, createInitialGameState, placePiece } from "../../../src/domain/game";
import type { GameState } from "../../../src/domain/gameTypes";
import {
  ACTIVE_RUN_SCHEMA_VERSION,
  inspectActiveRun,
  isValidGameState,
} from "../../../src/services/storage/schemas";
import { playOut } from "../../fixtures/daily/dailyTestPlayer";

const NOW = 1_797_900_000_000;

function envelope(state: unknown, schemaVersion = 4): string {
  return JSON.stringify({ schemaVersion, seq: 3, savedAt: NOW, state });
}

function dailyStart(practice = false): GameState {
  const puzzle = { ...buildDailyCandidate("2026-12-22", DAILY_VERSIONS[0], 0), verified: true };
  return createDailyGameState(puzzle, practice, NOW);
}

function dailyAfterOneMove(): GameState {
  const start = dailyStart();
  const log = playOut(start, { prefer: "first", powerUps: false });
  const first = log.moves[0];
  return placePiece(start, first.handId, first, NOW + 1).state;
}

describe("saved runs and the Daily", () => {
  it("keeps the save format at 4", () => {
    expect(ACTIVE_RUN_SCHEMA_VERSION).toBe(4);
  });

  it("opens a normal run saved by stage 2", () => {
    const normal = createInitialGameState("stage-2", NOW);
    const result = inspectActiveRun(envelope(normal));
    expect(result).toEqual({
      kind: "valid",
      value: { schemaVersion: 4, seq: 3, savedAt: NOW, state: normal },
    });
  });

  it("round-trips a Daily try with its copy to undo", () => {
    const state = dailyAfterOneMove();
    expect(state.undo?.daily).toEqual(state.daily);
    const result = inspectActiveRun(envelope(state));
    expect(result.kind).toBe("valid");
    if (result.kind !== "valid") return;
    expect(result.value.state).toEqual(state);
  });

  it("round-trips a finished Daily with an empty hand", () => {
    const finished = playOut(dailyStart(), { prefer: "last", powerUps: false }).state;
    if (finished.hand.length === 0) {
      expect(isValidGameState(finished)).toBe(true);
    }
    const emptyHandDone: GameState = {
      ...dailyStart(),
      hand: [],
      handRefills: 11,
      status: "gameOver",
    };
    expect(isValidGameState(emptyHandDone)).toBe(true);
  });

  it("still rejects an empty hand in a normal run or a Daily still playing", () => {
    const normal = createInitialGameState("stage-2", NOW);
    expect(isValidGameState({ ...normal, hand: [], status: "gameOver" })).toBe(false);
    expect(isValidGameState({ ...dailyStart(), hand: [], handRefills: 11 })).toBe(false);
    expect(
      isValidGameState({ ...dailyStart(), hand: [], handRefills: 5, status: "gameOver" }),
    ).toBe(false);
  });

  it.each<[string, unknown]>([
    [
      "a date that is not a date",
      { date: "tomorrow", versionId: 1, candidate: 0, practice: false },
    ],
    [
      "a version that is not a whole number",
      { date: "2026-12-22", versionId: 1.5, candidate: 0, practice: false },
    ],
    ["an unknown version", { date: "2026-12-22", versionId: 99, candidate: 0, practice: false }],
    ["a negative candidate", { date: "2026-12-22", versionId: 1, candidate: -1, practice: false }],
    ["no practice flag", { date: "2026-12-22", versionId: 1, candidate: 0 }],
    ["not an object", "daily"],
  ])("rejects a Daily with %s", (_label, daily) => {
    expect(isValidGameState({ ...dailyStart(), daily })).toBe(false);
  });

  it("rejects a Daily that used more than its free kit", () => {
    expect(isValidGameState({ ...dailyStart(), rewardedFreezeUses: 2 })).toBe(false);
    expect(isValidGameState({ ...dailyStart(), rewardedDefuseUses: 2 })).toBe(false);
    expect(isValidGameState({ ...dailyStart(), undoUses: 2 })).toBe(false);
  });

  it("drops a copy to undo that belongs to another Daily, keeping the try", () => {
    const state = dailyAfterOneMove();
    const mixed = {
      ...state,
      undo: { ...state.undo, daily: { ...state.daily, practice: true } },
    };
    expect(isValidGameState(mixed)).toBe(false);
    const result = inspectActiveRun(envelope(mixed));
    expect(result.kind).toBe("valid");
    if (result.kind !== "valid") return;
    expect(result.value.state.undo).toBeNull();
  });
});

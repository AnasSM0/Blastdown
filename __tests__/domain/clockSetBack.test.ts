/**
 * Playtest finding F1 (2027-01-01): a phone clock set back must never make a
 * run invalid. Every write of `lastUpdatedAt` stays at or after `startedAt`,
 * and a save whose only fault is a clock set back is repaired, not deleted.
 */
import {
  activateFreeze,
  applyRevive,
  applyRewardedDefuse,
  createDailyGameState,
  createInitialGameState,
  placePiece,
  undoLastMove,
  type TurnResult,
} from "../../src/domain/game";
import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import type { GameState } from "../../src/domain/gameTypes";
import { inspectActiveRun, isValidGameState } from "../../src/services/storage/schemas";
import { oneMoveFromTheEnd } from "../fixtures/continueBoards";
import { legalMoves } from "../fixtures/daily/dailyTestPlayer";

const START = 1_800_000_000_000;
const HOUR = 3_600_000;

function envelope(state: GameState): string {
  return JSON.stringify({ schemaVersion: 4, seq: 1, savedAt: START, state });
}

/** Play first legal moves until `until` holds (or the run ends). */
function playUntil(state: GameState, until: (s: GameState) => boolean, now: number): GameState {
  let current = state;
  for (let i = 0; i < 60 && current.status === "playing" && !until(current); i++) {
    const move = legalMoves(current)[0];
    const result = placePiece(current, move.handId, move, now);
    expect(result.ok).toBe(true);
    current = result.state;
  }
  return current;
}

function expectKeptValid(result: TurnResult, startedAt: number): void {
  expect(result.ok).toBe(true);
  expect(result.state.lastUpdatedAt).toBeGreaterThanOrEqual(startedAt);
  expect(isValidGameState(result.state)).toBe(true);
  const reloaded = inspectActiveRun(envelope(result.state));
  expect(reloaded.kind).toBe("valid");
}

describe("F1: every write keeps lastUpdatedAt at or after startedAt", () => {
  const behind = START - 60_000;

  it("a placement made with the clock set back", () => {
    const state = createInitialGameState("clock-place", START);
    const move = legalMoves(state)[0];
    expectKeptValid(placePiece(state, move.handId, move, behind), START);
  });

  it("Freeze, Defuse and Undo with the clock set back", () => {
    const withFuse = playUntil(
      createInitialGameState("clock-powers", START),
      (s) => Object.keys(s.activeTimers).length > 0 && s.undo !== null,
      START + 1_000,
    );
    expect(Object.keys(withFuse.activeTimers).length).toBeGreaterThan(0);
    expectKeptValid(activateFreeze(withFuse, behind), START);
    expectKeptValid(applyRewardedDefuse(withFuse, behind), START);
    expectKeptValid(undoLastMove(withFuse, START - 24 * HOUR), START);
  });

  it("the continue with the clock set back", () => {
    const ended = oneMoveFromTheEnd(START);
    const over = placePiece(ended, "last", { row: 0, column: 0 }, START + 1_000).state;
    expect(over.status).toBe("gameOver");
    expectKeptValid(applyRevive(over, behind), START);
  });

  it("a Daily try with the clock set back", () => {
    const daily = createDailyGameState(dailyPuzzleFor("2026-12-30"), false, START);
    const move = legalMoves(daily)[0];
    expectKeptValid(placePiece(daily, move.handId, move, START - 24 * HOUR), START);
  });
});

describe("F1: a stored save whose only fault is a clock set back is repaired", () => {
  function setBack(state: GameState): GameState {
    return {
      ...state,
      lastUpdatedAt: state.startedAt - HOUR,
      undo: state.undo ? { ...state.undo, lastUpdatedAt: state.startedAt - HOUR } : null,
    };
  }

  it("keeps the run, with the time moved up to its start", () => {
    const played = playUntil(
      createInitialGameState("repair-normal", START),
      (s) => s.undo !== null && s.turn >= 3,
      START + 5_000,
    );
    const stored = setBack(played);
    expect(isValidGameState(stored)).toBe(false);
    const result = inspectActiveRun(envelope(stored));
    expect(result.kind).toBe("valid");
    if (result.kind !== "valid") return;
    expect(result.value.state.lastUpdatedAt).toBe(played.startedAt);
    // The copy for Undo is repaired too, so the player keeps that undo.
    expect(result.value.state.undo).not.toBeNull();
    expect(result.value.state.undo?.lastUpdatedAt).toBe(played.startedAt);
    expect({ ...result.value.state, lastUpdatedAt: 0, undo: null }).toEqual({
      ...played,
      lastUpdatedAt: 0,
      undo: null,
    });
  });

  it("repairs a scored Daily try the same way", () => {
    const daily = playUntil(
      createDailyGameState(dailyPuzzleFor("2026-12-30"), false, START),
      (s) => s.turn >= 2,
      START + 5_000,
    );
    const result = inspectActiveRun(envelope(setBack(daily)));
    expect(result.kind).toBe("valid");
  });

  it("still rejects a save with any other fault", () => {
    const played = playUntil(
      createInitialGameState("repair-other", START),
      (s) => s.turn >= 2,
      START + 5_000,
    );
    const damaged = { ...setBack(played), piecesPlaced: played.piecesPlaced + 1 };
    expect(inspectActiveRun(envelope(damaged)).kind).toBe("invalid");
    const badTime = { ...played, startedAt: -5, lastUpdatedAt: -10 };
    expect(inspectActiveRun(envelope(badTime)).kind).toBe("invalid");
  });
});

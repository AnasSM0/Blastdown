import { readFileSync } from "fs";
import { DAILY_VERSIONS } from "../../../src/config/daily";
import { buildDailyCandidate } from "../../../src/domain/daily/dailyCandidate";
import type { DailyPuzzle } from "../../../src/domain/daily/dailyCandidate";
import {
  activateFreeze,
  applyRevive,
  applyRewardedDefuse,
  createDailyGameState,
  createInitialGameState,
  placePiece,
  undoLastMove,
} from "../../../src/domain/game";
import type { GameState, GridCell } from "../../../src/domain/gameTypes";
import {
  canActivateFreeze,
  canApplyRewardedDefuse,
  canRevive,
  canUndo,
  dailyPiecesLeft,
  getDefusesLeft,
  getFreezesLeft,
  isDaily,
  nextUndoIsFree,
  powerUpsAreFree,
  undosLeft,
} from "../../../src/domain/selectors";
import { playOut } from "../../fixtures/daily/dailyTestPlayer";

const NOW = 1_797_900_000_000;
const version = DAILY_VERSIONS[0];

function puzzle(date: string, candidate: number): DailyPuzzle {
  return { ...buildDailyCandidate(date, version, candidate), verified: true };
}

/** The first candidate of `date` that both test players finish. */
function finishablePuzzle(date: string): DailyPuzzle {
  for (let candidate = 0; candidate < 40; candidate++) {
    const candidatePuzzle = puzzle(date, candidate);
    const start = createDailyGameState(candidatePuzzle, false, NOW);
    const a = playOut(start, { prefer: "first", powerUps: true });
    const b = playOut(start, { prefer: "last", powerUps: false });
    if (a.state.piecesPlaced === 33 && b.state.piecesPlaced === 33) {
      return candidatePuzzle;
    }
  }
  throw new Error(`no finishable candidate for ${date}`);
}

describe("a Daily in the rules engine", () => {
  const today = finishablePuzzle("2026-12-22");

  it("starts on the puzzle's board and first hand", () => {
    const state = createDailyGameState(today, false, NOW);
    expect(state.grid).toEqual(today.board);
    expect(state.hand).toEqual(today.hands[0]);
    expect(state.handRefills).toBe(1);
    expect(state.rngState).toBe(today.rubbleSeed);
    expect(state.seed).toBe(`daily:v1:2026-12-22:c${today.candidate}`);
    expect(state.daily).toEqual({
      date: "2026-12-22",
      versionId: 1,
      candidate: today.candidate,
      practice: false,
    });
    expect(isDaily(state)).toBe(true);
    expect(dailyPiecesLeft(state)).toBe(33);
  });

  it("deals the same pieces whatever the player does", () => {
    const start = createDailyGameState(today, false, NOW);
    const a = playOut(start, { prefer: "first", powerUps: true });
    const b = playOut(start, { prefer: "last", powerUps: false });
    expect(a.state.explosions + a.state.rewardedFreezeUses).toBeGreaterThan(0);
    expect(a.state.rewardedFreezeUses + a.state.rewardedDefuseUses + a.state.undoUses).toBe(3);
    expect(a.state.grid).not.toEqual(b.state.grid);
    for (let index = 0; index < 11; index++) {
      const strip = (hand: GameState["hand"] | undefined) =>
        hand?.map(({ shapeId, colorId, live }) => ({ shapeId, colorId, live }));
      expect(strip(a.dealt.get(index))).toEqual(strip(today.hands[index]));
      expect(strip(b.dealt.get(index))).toEqual(strip(today.hands[index]));
    }
  });

  it("gives the same board, rubble included, for the same moves, scored or practice", () => {
    const scored = playOut(createDailyGameState(today, false, NOW), {
      prefer: "first",
      powerUps: false,
    });
    let practice = createDailyGameState(today, true, NOW);
    let now = NOW;
    for (const move of scored.moves) {
      practice = placePiece(practice, move.handId, move, ++now).state;
    }
    expect(practice.grid).toEqual(scored.state.grid);
    expect(practice.score).toBe(scored.state.score);
    expect(practice.daily?.practice).toBe(true);
  });

  it("finishes when the 33rd piece lands, without a refill or a game over", () => {
    const start = createDailyGameState(today, false, NOW);
    const played = playOut(start, { prefer: "last", powerUps: false });
    expect(played.state.piecesPlaced).toBe(33);
    expect(played.state.status).toBe("gameOver");
    expect(played.state.hand).toEqual([]);
    expect(dailyPiecesLeft(played.state)).toBe(0);
    expect(played.events[played.events.length - 1]).toEqual({
      type: "dailyFinished",
      allPlaced: true,
    });
    expect(played.events.some((event) => event.type === "gameOver")).toBe(false);
    expect(played.events.filter((event) => event.type === "handRefilled")).toHaveLength(10);
  });

  it("finishes early, not all placed, when nothing in the hand fits", () => {
    // Every empty cell alone in its row segment: a single fits, nothing longer.
    const grid: GridCell[][] = Array.from({ length: 8 }, (_, row) =>
      Array.from({ length: 8 }, (_, column): GridCell =>
        (row + column) % 2 === 0 ? { kind: "empty" } : { kind: "rubble", explosionId: "x" },
      ),
    );
    const base = createDailyGameState(today, false, NOW);
    const state: GameState = {
      ...base,
      grid,
      hand: [
        { handId: "hand-0-0", shapeId: "single", colorId: "cyan", live: false },
        { handId: "hand-0-1", shapeId: "line3h", colorId: "cyan", live: false },
      ],
    };
    const result = placePiece(state, "hand-0-0", { row: 0, column: 0 }, NOW + 1);
    expect(result.ok).toBe(true);
    expect(result.state.status).toBe("gameOver");
    expect(result.events[result.events.length - 1]).toEqual({
      type: "dailyFinished",
      allPlaced: false,
    });
    expect(result.events.some((event) => event.type === "gameOver")).toBe(false);
  });

  it("gives one free Freeze, Defuse and Undo and no revive", () => {
    let state = createDailyGameState(today, false, NOW);
    expect(powerUpsAreFree(state)).toBe(true);
    expect(getFreezesLeft(state)).toBe(1);
    expect(getDefusesLeft(state)).toBe(1);
    expect(undosLeft(state)).toBe(1);
    expect(nextUndoIsFree(state)).toBe(true);
    let now = NOW;
    while (Object.keys(state.activeTimers).length === 0) {
      state = placePiece(state, state.hand[0].handId, firstLegal(state), ++now).state;
    }
    expect(state.status).toBe("playing");

    expect(canActivateFreeze(state)).toBe(true);
    expect(activateFreeze(state, ++now).ok).toBe(true);
    const freezeUsed: GameState = { ...state, rewardedFreezeUses: 1 };
    expect(getFreezesLeft(freezeUsed)).toBe(0);
    expect(canActivateFreeze(freezeUsed)).toBe(false);
    expect(activateFreeze(freezeUsed, ++now).ok).toBe(false);

    expect(canApplyRewardedDefuse(state)).toBe(true);
    expect(applyRewardedDefuse(state, ++now).ok).toBe(true);
    const defuseUsed: GameState = { ...state, rewardedDefuseUses: 1 };
    expect(getDefusesLeft(defuseUsed)).toBe(0);
    expect(canApplyRewardedDefuse(defuseUsed)).toBe(false);
    expect(applyRewardedDefuse(defuseUsed, ++now).ok).toBe(false);

    expect(canUndo(state)).toBe(true);
    expect(undoLastMove(state, ++now).ok).toBe(true);
    const undoUsed: GameState = { ...state, undoUses: 1 };
    expect(undosLeft(undoUsed)).toBe(0);
    expect(nextUndoIsFree(undoUsed)).toBe(false);
    expect(canUndo(undoUsed)).toBe(false);
    expect(undoLastMove(undoUsed, ++now).ok).toBe(false);

    const ended: GameState = { ...state, status: "gameOver" };
    expect(canRevive(ended)).toBe(false);
    expect(applyRevive(ended, ++now).ok).toBe(false);
  });

  it("undoing the move that dealt a new hand brings the old hand back, and replaying deals the same", () => {
    let state = createDailyGameState(today, false, NOW);
    let now = NOW;
    while (state.hand.length > 1) {
      state = placePiece(state, state.hand[0].handId, firstLegal(state), ++now).state;
    }
    const last = state.hand[0];
    const origin = firstLegal(state);
    const dealt = placePiece(state, last.handId, origin, ++now).state;
    expect(dealt.handRefills).toBe(2);
    expect(dealt.hand).toEqual(today.hands[1]);

    const undone = undoLastMove(dealt, ++now).state;
    expect(undone.hand).toEqual([last]);
    expect(undone.handRefills).toBe(1);

    const again = placePiece(undone, last.handId, origin, ++now).state;
    expect(again.hand).toEqual(dealt.hand);
  });

  it("leaves a normal run as it was", () => {
    const normal = createInitialGameState("seed", 0);
    expect("daily" in normal).toBe(false);
    expect(isDaily(normal)).toBe(false);
    expect(powerUpsAreFree(normal)).toBe(false);
    expect(dailyPiecesLeft(normal)).toBe(0);
    const before = JSON.parse(
      readFileSync(`${__dirname}/../../fixtures/daily/normalInitialState.json`, "utf8"),
    ) as GameState;
    expect(normal).toEqual(before);
    const placed = placePiece(normal, normal.hand[0].handId, { row: 0, column: 0 }, 1).state;
    expect("daily" in placed).toBe(false);
  });
});

function firstLegal(state: GameState): { row: number; column: number } {
  const piece = state.hand[0];
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const result = placePiece(state, piece.handId, { row, column }, state.lastUpdatedAt + 1);
      if (result.ok) return { row, column };
    }
  }
  throw new Error("no legal move for the first piece");
}

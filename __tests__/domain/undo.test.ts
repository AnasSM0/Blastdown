import { FREE_UNDOS_PER_RUN, MAX_REWARDED_UNDOS_PER_RUN } from "../../src/config/balance";
import {
  activateFreeze,
  applyRevive,
  applyRewardedDefuse,
  createInitialGameState,
  placePiece,
  undoLastMove,
} from "../../src/domain/game";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import {
  canUndo,
  nextUndoIsFree,
  presentationTurn,
  undoBlockReason,
  undosLeft,
} from "../../src/domain/selectors";

const NOW = 1_752_800_000_000;
const LATER = NOW + 5_000;

function emptyGrid(): GridCell[][] {
  return Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
}

/** A run one move from an explosion: a lit single at (3,3) with 1 move left,
 *  and a hand of three singles. */
function aboutToExplode(): GameState {
  const grid = emptyGrid();
  grid[3][3] = { kind: "timed", pieceInstanceId: "piece-1", colorId: "purple" };
  return {
    ...createInitialGameState("undo-seed", NOW),
    turn: 1,
    piecesPlaced: 1,
    score: 400,
    grid,
    activeTimers: {
      "piece-1": {
        id: "piece-1",
        shapeId: "single",
        remainingTurns: 1,
        placedOnTurn: 1,
        colorId: "purple",
        core: { row: 3, column: 3 },
      },
    },
    hand: [
      { handId: "h1", shapeId: "single", colorId: "amber", live: false },
      { handId: "h2", shapeId: "single", colorId: "green", live: false },
      { handId: "h3", shapeId: "single", colorId: "cyan", live: false },
    ],
  };
}

function placeFirst(state: GameState, at = { row: 7, column: 7 }): GameState {
  const result = placePiece(state, state.hand[0].handId, at, LATER);
  expect(result.ok).toBe(true);
  return result.state;
}

describe("undo rules", () => {
  it("gives one free undo and two more by reward in a run", () => {
    expect(FREE_UNDOS_PER_RUN).toBe(1);
    expect(MAX_REWARDED_UNDOS_PER_RUN).toBe(2);
  });

  it("starts a run with nothing to undo", () => {
    const state = createInitialGameState("undo-seed", NOW);
    expect(state.undo).toBeNull();
    expect(state.undoUses).toBe(0);
    expect(canUndo(state)).toBe(false);
    expect(undoLastMove(state, NOW).ok).toBe(false);
  });

  it("keeps a copy of the run as it stood before the placement, holding no copy itself", () => {
    const before = aboutToExplode();
    const after = placeFirst(before);
    expect(after.undo).toEqual(before);
    expect(after.undo?.undo).toBeNull();
    expect(canUndo(after)).toBe(true);
  });

  it("takes back an explosion: rubble gone, score, fuses and the same hand back", () => {
    const before = aboutToExplode();
    const exploded = placeFirst(before);
    expect(exploded.explosions).toBe(1);
    expect(exploded.grid.flat().some((cell) => cell.kind === "rubble")).toBe(true);

    const result = undoLastMove(exploded, LATER + 1);
    expect(result.ok).toBe(true);
    expect(result.events).toEqual([{ type: "moveUndone" }]);
    const { undo, undoUses, lastUpdatedAt, ...restored } = result.state;
    const { undo: _u, undoUses: _n, lastUpdatedAt: _t, ...original } = before;
    expect(restored).toEqual(original);
    expect(undo).toBeNull();
    expect(undoUses).toBe(1);
    expect(lastUpdatedAt).toBe(LATER + 1);
    expect(result.state.grid.flat().some((cell) => cell.kind === "rubble")).toBe(false);
    expect(result.state.activeTimers["piece-1"].remainingTurns).toBe(1);

    // The same piece in the same place explodes again: the deal and the turn
    // are restored exactly.
    const again = placeFirst(result.state);
    expect(again.explosions).toBe(1);
    expect(again.grid).toEqual(exploded.grid);
    expect(again.hand).toEqual(exploded.hand);
    expect(again.score).toBe(exploded.score);
  });

  it("brings back the same next hand when the move had refilled it", () => {
    let state = createInitialGameState("refill-seed", NOW);
    // Play the first two pieces, keep the board otherwise untouched.
    const spots = [
      { row: 0, column: 0 },
      { row: 4, column: 0 },
      { row: 0, column: 4 },
    ];
    for (let index = 0; index < 2; index++) {
      const result = placePiece(state, state.hand[0].handId, spots[index], NOW);
      expect(result.ok).toBe(true);
      state = result.state;
    }
    const before = state;
    const refilled = placePiece(state, state.hand[0].handId, spots[2], NOW);
    expect(refilled.ok).toBe(true);
    expect(refilled.events.some((event) => event.type === "handRefilled")).toBe(true);

    const undone = undoLastMove(refilled.state, NOW).state;
    expect(undone.hand).toEqual(before.hand);
    expect(undone.rngState).toBe(before.rngState);
    expect(undone.handRefills).toBe(before.handRefills);
    const replayed = placePiece(undone, undone.hand[0].handId, spots[2], NOW);
    expect(replayed.state.hand).toEqual(refilled.state.hand);
  });

  it("goes back one step only: nothing to undo until the next placement", () => {
    const undone = undoLastMove(placeFirst(aboutToExplode()), LATER).state;
    expect(canUndo(undone)).toBe(false);
    expect(undoLastMove(undone, LATER).ok).toBe(false);
    const placedAgain = placeFirst(undone);
    expect(canUndo(placedAgain)).toBe(true);
    expect(placedAgain.undoUses).toBe(1);
  });

  it("allows three undos in a run, the first one free", () => {
    let state = aboutToExplode();
    expect(nextUndoIsFree(state)).toBe(true);
    expect(undosLeft(state)).toBe(3);
    for (let use = 1; use <= 3; use++) {
      state = undoLastMove(placeFirst(state), LATER).state;
      expect(state.undoUses).toBe(use);
      expect(nextUndoIsFree(state)).toBe(false);
      expect(undosLeft(state)).toBe(3 - use);
    }
    const spent = placeFirst(state);
    expect(canUndo(spent)).toBe(false);
    expect(undoLastMove(spent, LATER).ok).toBe(false);
  });

  it("cannot refund a Freeze or a Defuse: using either clears the copy", () => {
    const withFuse: GameState = {
      ...aboutToExplode(),
      activeTimers: {
        "piece-1": { ...aboutToExplode().activeTimers["piece-1"], remainingTurns: 4 },
      },
    };
    const afterMove = placeFirst(withFuse);
    expect(afterMove.undo).not.toBeNull();

    const frozen = activateFreeze(afterMove, LATER);
    expect(frozen.ok).toBe(true);
    expect(frozen.state.undo).toBeNull();
    expect(canUndo(frozen.state)).toBe(false);

    const defused = applyRewardedDefuse(afterMove, LATER);
    expect(defused.ok).toBe(true);
    expect(defused.state.undo).toBeNull();
    expect(canUndo(defused.state)).toBe(false);
  });

  it("keeps the uses already spent when it restores the copy", () => {
    const withFuse: GameState = {
      ...aboutToExplode(),
      rewardedFreezeUses: 2,
      rewardedDefuseUses: 1,
      activeTimers: {
        "piece-1": { ...aboutToExplode().activeTimers["piece-1"], remainingTurns: 4 },
      },
    };
    const moved = placeFirst(withFuse);
    const undone = undoLastMove(moved, LATER).state;
    expect(undone.rewardedFreezeUses).toBe(2);
    expect(undone.rewardedDefuseUses).toBe(1);
  });

  it("is not offered after the run has ended", () => {
    const placed = placeFirst(aboutToExplode());
    const ended: GameState = { ...placed, status: "gameOver" };
    expect(canUndo(ended)).toBe(false);
    expect(undoLastMove(ended, LATER).ok).toBe(false);
    // The dormant revive cannot bring a copy back either.
    const revived = applyRevive(ended, LATER);
    expect(revived.ok).toBe(true);
    expect(revived.state.undo).toBeNull();
  });

  it("says plainly why Undo cannot be used", () => {
    const fresh = aboutToExplode();
    expect(undoBlockReason(fresh)).toBe("NO MOVE");
    expect(undoBlockReason(placeFirst(fresh))).toBeNull();
    expect(undoBlockReason({ ...placeFirst(fresh), undoUses: 3 })).toBe("NONE LEFT");
  });

  it("numbers presentation turns so they only move forward across an undo", () => {
    const before = aboutToExplode();
    const placed = placeFirst(before);
    const undone = undoLastMove(placed, LATER).state;
    const replayed = placeFirst(undone);
    const turns = [before, placed, undone, replayed].map(presentationTurn);
    expect(turns).toEqual([1, 2, 3, 4]);
  });
});

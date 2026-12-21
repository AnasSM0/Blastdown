import { createInitialGameState, placePiece } from "../../src/domain/game";
import type { GameEvent } from "../../src/domain/events";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import { NO_HINTS_SEEN, hintFor, hintText, markHintSeen } from "../../src/ui/powerUpHints";

const NOW = 1_752_800_000_000;

function withFuse(remainingTurns: number): GameState {
  const grid: GridCell[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
  grid[3][3] = { kind: "timed", pieceInstanceId: "piece-1", colorId: "purple" };
  return {
    ...createInitialGameState("hint-seed", NOW),
    turn: 1,
    piecesPlaced: 1,
    grid,
    activeTimers: {
      "piece-1": {
        id: "piece-1",
        shapeId: "single",
        remainingTurns,
        placedOnTurn: 1,
        colorId: "purple",
        core: { row: 3, column: 3 },
      },
    },
  };
}

/** A run after `moves` placements of plain singles on an empty board. */
function afterMoves(moves: number): GameState {
  let state: GameState = {
    ...createInitialGameState("hint-moves", NOW),
    hand: [
      { handId: "a", shapeId: "single", colorId: "amber", live: false },
      { handId: "b", shapeId: "single", colorId: "green", live: false },
      { handId: "c", shapeId: "single", colorId: "cyan", live: false },
    ],
  };
  for (let move = 0; move < moves; move++) {
    const result = placePiece(state, state.hand[0].handId, { row: move, column: move }, NOW);
    expect(result.ok).toBe(true);
    state = result.state;
  }
  return state;
}

const NONE: readonly GameEvent[] = [];

describe("first-use power-up hints", () => {
  it("shows nothing while no fuse is low and nothing can be undone", () => {
    expect(hintFor(withFuse(4), NONE, NO_HINTS_SEEN)).toBeNull();
    expect(hintFor(createInitialGameState("fresh", NOW), NONE, NO_HINTS_SEEN)).toBeNull();
  });

  it("names Freeze and Defuse the first time a fuse reaches 2 or less", () => {
    for (const left of [2, 1]) {
      expect(hintFor(withFuse(left), NONE, NO_HINTS_SEEN)).toBe("fuse");
    }
    expect(hintText("fuse", NO_HINTS_SEEN)).toMatch(/FREEZE.*DEFUSE/);
  });

  it("names only the fuse power-up not yet seen", () => {
    const seenFreeze = markHintSeen(NO_HINTS_SEEN, "freeze");
    expect(hintFor(withFuse(2), NONE, seenFreeze)).toBe("fuse");
    expect(hintText("fuse", seenFreeze)).toMatch(/DEFUSE/);
    expect(hintText("fuse", seenFreeze)).not.toMatch(/FREEZE/);
    const seenBoth = markHintSeen(seenFreeze, "defuse");
    expect(hintFor(withFuse(2), NONE, seenBoth)).toBeNull();
  });

  it("names Undo after the fifth move, once something can be undone", () => {
    expect(hintFor(afterMoves(4), NONE, NO_HINTS_SEEN)).toBeNull();
    expect(hintFor(afterMoves(5), NONE, NO_HINTS_SEEN)).toBe("undo");
    expect(hintText("undo", NO_HINTS_SEEN)).toMatch(/UNDO/);
    expect(hintFor(afterMoves(5), NONE, markHintSeen(NO_HINTS_SEEN, "undo"))).toBeNull();
  });

  it("names Undo after the first explosion", () => {
    const exploded = afterMoves(1);
    const events: GameEvent[] = [
      { type: "explosionStarted", explosionId: "x", pieceId: "p", sourceCells: [] },
    ];
    expect(hintFor(exploded, events, NO_HINTS_SEEN)).toBe("undo");
  });

  it("says nothing once the run has ended", () => {
    expect(hintFor({ ...withFuse(1), status: "gameOver" }, NONE, NO_HINTS_SEEN)).toBeNull();
  });

  it("marks the power-ups a hint named as seen", () => {
    expect(markHintSeen(NO_HINTS_SEEN, "fuse")).toEqual({
      freeze: true,
      defuse: true,
      undo: false,
    });
    expect(markHintSeen(NO_HINTS_SEEN, "undo")).toEqual({
      freeze: false,
      defuse: false,
      undo: true,
    });
  });
});

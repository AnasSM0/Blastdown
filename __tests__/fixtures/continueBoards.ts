import { createInitialGameState } from "../../src/domain/game";
import type { GameState, GridCell, HandPiece } from "../../src/domain/gameTypes";

export const CONTINUE_NOW = 1_752_800_000_000;

/** A full board with one empty cell in every row and column except rows 0, 2
 *  and columns 0, 2. A `line4h` fits once rows 0, 2 are cleared; a `square2x2`
 *  needs row 1 and column 1 as well. */
const SPARSE_EMPTIES = new Set(["1:5", "3:7", "4:1", "5:3", "6:4", "7:6"]);

export function sparseBoard(): GridCell[][] {
  return Array.from({ length: 8 }, (_, row) =>
    Array.from({ length: 8 }, (_unused, column): GridCell =>
      SPARSE_EMPTIES.has(`${row}:${column}`)
        ? { kind: "empty" }
        : { kind: "normal", colorId: "cyan" },
    ),
  );
}

export function handOf(...shapeIds: string[]): HandPiece[] {
  return shapeIds.map((shapeId, index) => ({
    handId: `stuck-${index}`,
    shapeId,
    colorId: "amber",
    live: false,
  }));
}

/** A normal run ended on the sparse board, with two fuse pieces:
 *  - `fA` (line2v at 0,4 and 1,4): its numbered cell is in row 0, which the
 *    blast clears; its other cell is outside the blast.
 *  - `fB` (line2h at 5,1 and 5,2): its numbered cell survives; column 2, which
 *    the blast clears, cuts its other cell. */
export function endedRunWithFuses(): GameState {
  const grid = sparseBoard();
  grid[0][4] = { kind: "timed", pieceInstanceId: "fA", colorId: "purple" };
  grid[1][4] = { kind: "timed", pieceInstanceId: "fA", colorId: "purple" };
  grid[5][1] = { kind: "timed", pieceInstanceId: "fB", colorId: "green" };
  grid[5][2] = { kind: "timed", pieceInstanceId: "fB", colorId: "green" };
  const base = createInitialGameState("continue-seed", CONTINUE_NOW);
  return {
    ...base,
    grid,
    hand: handOf("line4h"),
    activeTimers: {
      fA: {
        id: "fA",
        shapeId: "line2v",
        remainingTurns: 3,
        placedOnTurn: 5,
        colorId: "purple",
        core: { row: 0, column: 4 },
      },
      fB: {
        id: "fB",
        shapeId: "line2h",
        remainingTurns: 4,
        placedOnTurn: 6,
        colorId: "green",
        core: { row: 5, column: 1 },
      },
    },
    turn: 10,
    piecesPlaced: 10,
    score: 1_234,
    combo: 2,
    bestCombo: 3,
    placementsSinceClear: 1,
    linesCleared: 4,
    piecesDefused: 1,
    rubbleCleared: 2,
    explosions: 1,
    freezeTurnsRemaining: 0,
    handRefills: 4,
    status: "gameOver",
    lastUpdatedAt: CONTINUE_NOW + 50_000,
  };
}

/** A normal run whose next placement, `last` at row 0 column 0, leaves no legal
 *  move; `stuck` cannot fit before or after. */
export function oneMoveFromTheEnd(now: number, overrides: Partial<GameState> = {}): GameState {
  const grid: GridCell[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "normal", colorId: "cyan" })),
  );
  for (let row = 0; row < 8; row++) {
    grid[row][row] = { kind: "empty" };
    grid[row][(row + 1) % 8] = { kind: "empty" };
  }
  return {
    ...createInitialGameState("near-end", now),
    turn: 30,
    piecesPlaced: 30,
    score: 5000,
    grid,
    hand: [
      { handId: "last", shapeId: "single", colorId: "amber", live: false },
      { handId: "stuck", shapeId: "square2x2", colorId: "purple", live: false },
    ],
    ...overrides,
  };
}

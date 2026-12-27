import { chooseBlastLines, rankLinesByFullness } from "../../src/domain/continueBlast";
import { applyRevive, createInitialGameState } from "../../src/domain/game";
import { isGameOver } from "../../src/domain/gameOver";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import { clearLines } from "../../src/domain/lineClearing";
import { SHAPE_CATALOG } from "../../src/domain/shapes";
import { CONTINUE_NOW as NOW, handOf, sparseBoard } from "../fixtures/continueBoards";

function grid(fill: (row: number, column: number) => GridCell): GridCell[][] {
  return Array.from({ length: 8 }, (_, row) =>
    Array.from({ length: 8 }, (_unused, column) => fill(row, column)),
  );
}

const EMPTY: GridCell = { kind: "empty" };
const BLOCK: GridCell = { kind: "normal", colorId: "cyan" };

const hand = handOf;

describe("rankLinesByFullness", () => {
  it("ranks rows and columns fullest first, counting rubble, ties to the lower index", () => {
    const board = grid((row, column) => {
      if (row === 3 && column < 2) return { kind: "rubble", explosionId: "e1" };
      if ((row === 3 || row === 5) && column < 6) return BLOCK;
      if (row === 6 && column < 3) return BLOCK;
      if (row === 0 && column === 7) return BLOCK;
      return EMPTY;
    });

    expect(rankLinesByFullness(board)).toEqual({
      rows: [3, 5, 6, 0, 1, 2, 4, 7],
      columns: [0, 1, 2, 3, 4, 5, 7, 6],
    });
  });
});

describe("chooseBlastLines", () => {
  it("clears the two fullest rows and columns when a hand piece then fits", () => {
    const board = sparseBoard();
    const pieces = hand("line4h");
    expect(isGameOver(board, pieces)).toBe(true);

    expect(chooseBlastLines(board, pieces)).toEqual({ rows: [0, 2], columns: [0, 2] });
  });

  it("clears a third row and column when no hand piece fits after two", () => {
    const board = sparseBoard();
    const pieces = hand("square2x2");
    expect(isGameOver(board, pieces)).toBe(true);
    // Two of each are not enough for a 2×2 piece on this board.
    expect(isGameOver(clearLines(board, [0, 2], [0, 2]), pieces)).toBe(true);

    const lines = chooseBlastLines(board, pieces);

    expect(lines).toEqual({ rows: [0, 2, 1], columns: [0, 2, 1] });
    expect(isGameOver(clearLines(board, lines.rows, lines.columns), pieces)).toBe(false);
  });

  it("always ends with a placeable piece on a full board", () => {
    for (const shape of SHAPE_CATALOG) {
      const state: GameState = {
        ...createInitialGameState("blast-full", NOW),
        grid: grid(() => BLOCK),
        hand: hand(shape.id, shape.id, shape.id),
        activeTimers: {},
        status: "gameOver",
      };

      const result = applyRevive(state, NOW + 1);

      expect(result.ok).toBe(true);
      expect(isGameOver(result.state.grid, result.state.hand)).toBe(false);
    }
  });
});

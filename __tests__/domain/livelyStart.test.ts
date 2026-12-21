import { createInitialGameState, placePiece } from "../../src/domain/game";
import type { ActiveTimedPiece, GameState, GridCell, HandPiece } from "../../src/domain/gameTypes";
import { generateHand } from "../../src/domain/handGeneration";
import { canPlaceShapeAnywhere } from "../../src/domain/gameOver";
import { createInitialRngState } from "../../src/domain/seededRandom";
import {
  getComboMovesLeft,
  getNextFuseCountdown,
  getTimerBadgePlacements,
} from "../../src/domain/selectors";
import { getShapeById } from "../../src/domain/shapes";

const NOW = 1_797_500_000_000;
const SPARE: HandPiece = { handId: "spare", shapeId: "single", colorId: "amber", live: false };

function emptyGrid(): GridCell[][] {
  return Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
}

function craft(overrides: Partial<GameState>): GameState {
  return { ...createInitialGameState("lively-seed", NOW), ...overrides };
}

function cellsOf(piece: HandPiece): number {
  return getShapeById(piece.shapeId)!.cells.length;
}

function liveCount(hand: readonly HandPiece[]): number {
  return hand.filter((piece) => piece.live).length;
}

/** Row 7 is full except column 7. A vertical fuse piece stands in column 0,
 *  with its numbered cell in row `coreRow`. */
function boardWithFuse(coreRow: number, remainingTurns: number): GameState {
  const grid = emptyGrid();
  for (let column = 1; column < 7; column++) {
    grid[7][column] = { kind: "normal", colorId: "cyan" };
  }
  for (const row of [5, 6, 7]) {
    grid[row][0] = { kind: "timed", pieceInstanceId: "fuse", colorId: "purple" };
  }
  const fuse: ActiveTimedPiece = {
    id: "fuse",
    shapeId: "line3v",
    remainingTurns,
    placedOnTurn: 1,
    colorId: "purple",
    core: { row: coreRow, column: 0 },
  };
  return craft({
    turn: 3,
    piecesPlaced: 3,
    grid,
    hand: [{ handId: "filler", shapeId: "single", colorId: "amber", live: false }, SPARE],
    activeTimers: { fuse },
  });
}

describe("which pieces carry a fuse", () => {
  it("puts exactly one fuse in the opening hand when a shape is large enough", () => {
    for (let index = 0; index < 200; index++) {
      const { hand } = createInitialGameState(`opening-${index}`, NOW);
      const eligible = hand.filter((piece) => cellsOf(piece) >= 3).length;
      expect(liveCount(hand)).toBe(Math.min(1, eligible));
    }
  });

  it("never puts a fuse on a one- or two-cell shape", () => {
    for (let index = 0; index < 300; index++) {
      const { hand } = generateHand(createInitialRngState(`small-${index}`), {
        refillIndex: 30,
        turn: 90,
      });
      for (const piece of hand) {
        if (piece.live) expect(cellsOf(piece)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("adds a second fuse some of the time from turn 31 and always from turn 81", () => {
    const deal = (turn: number) => {
      let dealt = 0;
      let second = 0;
      for (let index = 0; index < 1500; index++) {
        const { hand } = generateHand(createInitialRngState(`ramp-${turn}-${index}`), {
          refillIndex: 10,
          turn,
        });
        if (hand.filter((piece) => cellsOf(piece) >= 3).length < 2) continue;
        dealt += 1;
        if (liveCount(hand) === 2) second += 1;
      }
      return second / dealt;
    };
    expect(deal(30)).toBe(0);
    expect(deal(31)).toBeGreaterThan(0.3);
    expect(deal(31)).toBeLessThan(0.4);
    expect(deal(81)).toBe(1);
  });

  it("places a piece without a fuse as ordinary blocks with no countdown", () => {
    const state = craft({
      hand: [{ handId: "plain", shapeId: "line3h", colorId: "cyan", live: false }, SPARE],
    });
    const { state: next } = placePiece(state, "plain", { row: 0, column: 0 }, NOW);
    expect(next.grid[0].slice(0, 3)).toEqual([
      { kind: "normal", colorId: "cyan" },
      { kind: "normal", colorId: "cyan" },
      { kind: "normal", colorId: "cyan" },
    ]);
    expect(next.activeTimers).toEqual({});
  });

  it("numbers the first cell of a placed fuse piece", () => {
    const state = craft({
      hand: [{ handId: "fuse", shapeId: "lSmallMirrored", colorId: "cyan", live: true }, SPARE],
    });
    const { state: next } = placePiece(state, "fuse", { row: 2, column: 3 }, NOW);
    expect(Object.values(next.activeTimers)[0]).toMatchObject({
      remainingTurns: 7,
      core: { row: 2, column: 4 },
    });
    expect(getTimerBadgePlacements(next)).toMatchObject([
      { position: { row: 2, column: 4 }, remainingTurns: 7 },
    ]);
  });

  it("tells the tray how long a fuse would be if placed now", () => {
    expect(getNextFuseCountdown(craft({ turn: 14 }))).toBe(7);
    expect(getNextFuseCountdown(craft({ turn: 15 }))).toBe(6);
    expect(getNextFuseCountdown(craft({ turn: 75 }))).toBe(4);
  });
});

describe("defusing by the numbered cell", () => {
  it("defuses when the numbered cell is cleared and leaves ordinary blocks", () => {
    const result = placePiece(boardWithFuse(7, 1), "filler", { row: 7, column: 7 }, NOW);
    expect(result.state.activeTimers).toEqual({});
    expect(result.state.grid[5][0]).toEqual({ kind: "normal", colorId: "purple" });
    expect(result.state.grid[6][0]).toEqual({ kind: "normal", colorId: "purple" });
    expect(result.state.grid[7][0]).toEqual({ kind: "empty" });
    expect(result.state.piecesDefused).toBe(1);
    expect(result.events).toContainEqual({
      type: "pieceDefused",
      pieceId: "fuse",
      bonus: 35,
      remainingTurns: 1,
    });
  });

  it("keeps counting when only other cells are cleared", () => {
    const result = placePiece(boardWithFuse(5, 4), "filler", { row: 7, column: 7 }, NOW);
    expect(result.state.activeTimers.fuse.remainingTurns).toBe(3);
    expect(result.state.piecesDefused).toBe(0);
    expect(getTimerBadgePlacements(result.state)).toMatchObject([
      { pieceId: "fuse", position: { row: 5, column: 0 }, remainingTurns: 3 },
    ]);
  });

  it("defuses the piece that was just placed if its numbered cell clears at once", () => {
    const grid = emptyGrid();
    for (let column = 1; column < 8; column++) {
      grid[0][column] = { kind: "normal", colorId: "cyan" };
    }
    const state = craft({
      grid,
      hand: [{ handId: "fuse", shapeId: "line3v", colorId: "amber", live: true }],
    });
    const { state: next } = placePiece(state, "fuse", { row: 0, column: 0 }, NOW);
    expect(next.activeTimers).toEqual({});
    expect(next.piecesDefused).toBe(1);
    expect(next.grid[1][0]).toEqual({ kind: "normal", colorId: "amber" });
  });
});

describe("combo window", () => {
  function miss(state: GameState, column: number): GameState {
    const hand = [{ handId: `m${column}`, shapeId: "single", colorId: "cyan", live: false }, SPARE];
    return placePiece({ ...state, hand }, `m${column}`, { row: 0, column }, NOW).state;
  }

  it("survives two placements without a clear and ends on the third", () => {
    const start = craft({ combo: 3, bestCombo: 3 });
    expect(getComboMovesLeft(start)).toBe(2);
    const first = miss(start, 0);
    expect([first.combo, getComboMovesLeft(first)]).toEqual([3, 1]);
    const second = miss(first, 2);
    expect([second.combo, getComboMovesLeft(second)]).toEqual([3, 0]);
    const third = miss(second, 4);
    expect([third.combo, third.placementsSinceClear]).toEqual([0, 0]);
  });

  it("goes up and refills the window on a clear", () => {
    const state = { ...boardWithFuse(5, 4), combo: 2, bestCombo: 2, placementsSinceClear: 2 };
    const { state: next } = placePiece(state, "filler", { row: 7, column: 7 }, NOW);
    expect([next.combo, next.placementsSinceClear]).toEqual([3, 0]);
  });

  it("ends when a fuse goes off", () => {
    const state = { ...boardWithFuse(5, 1), combo: 2, bestCombo: 2, placementsSinceClear: 1 };
    const { state: next } = placePiece(state, "filler", { row: 0, column: 7 }, NOW);
    expect(next.explosions).toBe(1);
    expect([next.combo, next.placementsSinceClear]).toEqual([0, 0]);
  });
});

describe("fair deal", () => {
  it("avoids repeated shapes and keeps the first two hands small or medium", () => {
    for (let index = 0; index < 200; index++) {
      for (const refillIndex of [0, 1, 5]) {
        const { hand } = generateHand(createInitialRngState(`fair-${index}`), {
          refillIndex,
          turn: refillIndex * 3 + 1,
        });
        expect(new Set(hand.map((piece) => piece.shapeId)).size).toBe(3);
        if (refillIndex < 2) {
          for (const piece of hand) {
            expect(getShapeById(piece.shapeId)!.category).not.toBe("large");
          }
        }
      }
    }
  });

  it("redraws a hand that does not fit the board", () => {
    // Only isolated single-cell holes are open, so just one shape can fit.
    const grid = emptyGrid().map((row, rowIndex) =>
      row.map((cell, column): GridCell =>
        (rowIndex + column) % 2 === 0 ? cell : { kind: "normal", colorId: "cyan" },
      ),
    );
    const fits = (hand: readonly HandPiece[]) =>
      hand.some((piece) => canPlaceShapeAnywhere(grid, getShapeById(piece.shapeId)!));
    let fair = 0;
    let blind = 0;
    for (let index = 0; index < 200; index++) {
      const rng = createInitialRngState(`fit-${index}`);
      const options = { refillIndex: 10, turn: 31 };
      if (fits(generateHand(rng, { ...options, grid }).hand)) fair += 1;
      if (fits(generateHand(rng, options).hand)) blind += 1;
    }
    expect(fair).toBeGreaterThanOrEqual(198);
    expect(blind).toBeLessThan(120);
  });
});

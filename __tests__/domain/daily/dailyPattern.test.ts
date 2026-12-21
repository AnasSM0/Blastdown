import { PIECE_COLOR_IDS } from "../../../src/config/balance";
import { DAILY_VERSIONS } from "../../../src/config/daily";
import {
  PATTERN_FAMILIES,
  buildStartingBoard,
  buildStartingPattern,
} from "../../../src/domain/daily/dailyPattern";
import type { GridCell } from "../../../src/domain/gameTypes";
import { createInitialRngState } from "../../../src/domain/seededRandom";

const version = DAILY_VERSIONS[0];
function filled(board: GridCell[][]): { row: number; column: number }[] {
  const cells: { row: number; column: number }[] = [];
  board.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell.kind !== "empty") cells.push({ row: r, column: c });
    }),
  );
  return cells;
}

/** Groups of filled cells joined side to side. */
function clumps(board: GridCell[][]): { row: number; column: number }[][] {
  const seen = new Set<string>();
  const groups: { row: number; column: number }[][] = [];
  for (const start of filled(board)) {
    if (seen.has(`${start.row},${start.column}`)) continue;
    const group: { row: number; column: number }[] = [];
    const stack = [start];
    seen.add(`${start.row},${start.column}`);
    while (stack.length > 0) {
      const cell = stack.pop()!;
      group.push(cell);
      for (const [dr, dc] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const row = cell.row + dr;
        const column = cell.column + dc;
        const key = `${row},${column}`;
        if (row < 0 || row > 7 || column < 0 || column > 7 || seen.has(key)) continue;
        if (board[row][column].kind === "empty") continue;
        seen.add(key);
        stack.push({ row, column });
      }
    }
    groups.push(group);
  }
  return groups;
}

const seeds = Array.from({ length: 500 }, (_, index) => createInitialRngState(`pattern-${index}`));

describe("daily starting board", () => {
  it("places 10 to 16 plain blocks in the normal colours", () => {
    for (const seed of seeds) {
      const board = buildStartingBoard(seed, version);
      expect(board).toHaveLength(8);
      let blocks = 0;
      for (const row of board) {
        expect(row).toHaveLength(8);
        for (const cell of row) {
          if (cell.kind === "empty") continue;
          expect(cell.kind).toBe("normal");
          if (cell.kind === "normal") {
            expect(PIECE_COLOR_IDS).toContain(cell.colorId);
          }
          blocks += 1;
        }
      }
      expect(blocks).toBeGreaterThanOrEqual(10);
      expect(blocks).toBeLessThanOrEqual(16);
    }
  });

  it("fills no row and no column more than 5 of 8", () => {
    for (const seed of seeds) {
      const board = buildStartingBoard(seed, version);
      for (let index = 0; index < 8; index++) {
        const rowFill = board[index].filter((cell) => cell.kind !== "empty").length;
        const columnFill = board.filter((row) => row[index].kind !== "empty").length;
        expect(rowFill).toBeLessThanOrEqual(5);
        expect(columnFill).toBeLessThanOrEqual(5);
      }
    }
  });

  it("gives the same board for the same seed", () => {
    for (const seed of seeds.slice(0, 50)) {
      expect(buildStartingBoard(seed, version)).toEqual(buildStartingBoard(seed, version));
    }
  });

  it("draws from exactly the six families the owner kept", () => {
    expect([...PATTERN_FAMILIES].sort()).toEqual(
      ["corners", "islands", "mirror", "pillars", "rings", "stairs"].sort(),
    );
    const families = new Set(seeds.map((seed) => buildStartingPattern(seed, version).family));
    expect([...families].sort()).toEqual([...PATTERN_FAMILIES].sort());
  });

  it("keeps the limits in every family", () => {
    const seen = new Map<string, number>();
    for (const seed of seeds) {
      const { family, board } = buildStartingPattern(seed, version);
      seen.set(family, (seen.get(family) ?? 0) + 1);
      expect(filled(board).length).toBeGreaterThanOrEqual(10);
      expect(filled(board).length).toBeLessThanOrEqual(16);
      for (let index = 0; index < 8; index++) {
        expect(board[index].filter((cell) => cell.kind !== "empty").length).toBeLessThanOrEqual(5);
        expect(board.filter((row) => row[index].kind !== "empty").length).toBeLessThanOrEqual(5);
      }
    }
    // Each family is tried on a fair share of the 500 seeds.
    for (const family of PATTERN_FAMILIES) {
      expect(seen.get(family) ?? 0).toBeGreaterThanOrEqual(40);
    }
  });

  it("mirrored boards are mirrored", () => {
    for (const seed of seeds) {
      const { family, board } = buildStartingPattern(seed, version);
      if (family !== "mirror") continue;
      for (const row of board) {
        for (let column = 0; column < 8; column++) {
          expect(row[column].kind).toBe(row[7 - column].kind);
        }
      }
    }
  });

  it("islands are at least four separate clumps of at most four cells, none touching", () => {
    for (const seed of seeds) {
      const { family, board } = buildStartingPattern(seed, version);
      if (family !== "islands") continue;
      const groups = clumps(board);
      expect(groups.length).toBeGreaterThanOrEqual(4);
      for (const group of groups) {
        expect(group.length).toBeLessThanOrEqual(4);
      }
      // Not even corner to corner: each clump reads as its own island.
      const owner = new Map<string, number>();
      groups.forEach((group, index) =>
        group.forEach((cell) => owner.set(`${cell.row},${cell.column}`, index)),
      );
      for (const [key, index] of owner) {
        const [row, column] = key.split(",").map(Number);
        for (const dr of [-1, 0, 1]) {
          for (const dc of [-1, 0, 1]) {
            const other = owner.get(`${row + dr},${column + dc}`);
            if (other !== undefined) expect(other).toBe(index);
          }
        }
      }
    }
  });

  it("pillars are two or three upright bars of different heights standing on the floor", () => {
    for (const seed of seeds) {
      const { family, board } = buildStartingPattern(seed, version);
      if (family !== "pillars") continue;
      const heights = Array.from({ length: 8 }, (_, column) => {
        const cells = board.map((row) => row[column].kind !== "empty");
        const height = cells.filter(Boolean).length;
        // Filled cells are exactly the bottom `height` rows of the column.
        cells.forEach((isFilled, row) => expect(isFilled).toBe(row >= 8 - height));
        return height;
      });
      // A bar is a run of side-by-side columns of one height.
      const bars: number[] = [];
      for (let column = 0; column < 8; column++) {
        if (heights[column] === 0) continue;
        if (column > 0 && heights[column - 1] > 0) {
          expect(heights[column]).toBe(heights[column - 1]);
          continue;
        }
        bars.push(heights[column]);
      }
      expect(bars.length).toBeGreaterThanOrEqual(2);
      expect(bars.length).toBeLessThanOrEqual(3);
      expect(new Set(bars).size).toBe(bars.length);
      for (const height of bars) expect(height).toBeGreaterThanOrEqual(2);
    }
  });
});

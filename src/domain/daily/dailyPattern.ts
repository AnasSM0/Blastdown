import type { DailyVersion } from "../../config/daily";
import { PIECE_COLOR_IDS } from "../../config/balance";
import { BOARD_SIZE, createEmptyBoard } from "../board";
import type { GridCell } from "../gameTypes";
import type { CellPosition } from "../placement";
import { nextInt } from "../seededRandom";

/** The six starting-board families the owner saw and kept
 *  (docs/superpowers/specs/2026-12-21-v2-stage-3-daily-look.md). */
export type PatternFamily = "mirror" | "corners" | "stairs" | "rings" | "islands" | "pillars";

export const PATTERN_FAMILIES: readonly PatternFamily[] = [
  "mirror",
  "corners",
  "stairs",
  "rings",
  "islands",
  "pillars",
];

type Rng = { state: number };

function int(rng: Rng, maxExclusive: number): number {
  const pick = nextInt(rng.state, maxExclusive);
  rng.state = pick.nextState;
  return pick.value;
}

function colour(rng: Rng): string {
  return PIECE_COLOR_IDS[int(rng, PIECE_COLOR_IDS.length)];
}

const LAST = BOARD_SIZE - 1;

/** Small clump shapes for islands, by size: offsets from the clump's corner. */
const CLUMP_SHAPES: readonly (readonly (readonly [number, number])[])[][] = [
  [],
  [[[0, 0]]],
  [
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0, 0],
      [1, 0],
    ],
  ],
  [
    [
      [0, 0],
      [0, 1],
      [0, 2],
    ],
    [
      [0, 0],
      [1, 0],
      [2, 0],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [0, 1],
      [1, 0],
    ],
  ],
  [
    [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [2, 1],
    ],
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 1],
    ],
  ],
];

/** Sizes an island clump is drawn from: mostly small. */
const CLUMP_SIZES = [1, 2, 2, 3, 3, 4] as const;

/**
 * Two or three upright bars standing on the floor, of different heights, one
 * or two columns wide, with a gap between them. Sized to land between
 * `minBlocks` and `maxBlocks` and to keep every row and column within
 * `maxLineFill`.
 */
function pillarGroups(rng: Rng, version: DailyVersion): CellPosition[][] {
  const { minBlocks, maxBlocks, maxLineFill } = version.pattern;
  for (let attempt = 0; attempt < 100; attempt++) {
    const count = 2 + int(rng, 2);
    const widths = Array.from({ length: count }, () => 1 + int(rng, 2));
    const totalWidth = widths.reduce((sum, width) => sum + width, 0);
    // The floor row holds every bar, so their widths share its limit.
    if (totalWidth > maxLineFill || totalWidth + count - 1 > BOARD_SIZE) continue;
    const heights: number[] = [];
    while (heights.length < count) {
      const height = 2 + int(rng, maxLineFill - 1);
      if (!heights.includes(height)) heights.push(height);
    }
    const blocks = widths.reduce((sum, width, index) => sum + width * heights[index], 0);
    if (blocks < minBlocks || blocks > maxBlocks) continue;
    // Spread the spare columns as gaps before, between and after the bars.
    let spare = BOARD_SIZE - totalWidth - (count - 1);
    let column = int(rng, spare + 1);
    spare -= column;
    const groups: CellPosition[][] = [];
    widths.forEach((width, index) => {
      const bar: CellPosition[] = [];
      for (let dc = 0; dc < width; dc++) {
        for (let dr = 0; dr < heights[index]; dr++) {
          bar.push({ row: LAST - dr, column: column + dc });
        }
      }
      groups.push(bar);
      const gap = int(rng, spare + 1);
      spare -= gap;
      column += width + 1 + gap;
    });
    return groups;
  }
  // Never reached with version 1's limits; kept so the board is always built.
  return [
    [0, 1, 2, 3, 4].flatMap((dr) => [
      { row: LAST - dr, column: 1 },
      { row: LAST - dr, column: 2 },
    ]),
    [0, 1, 2].map((dr) => ({ row: LAST - dr, column: 5 })),
  ];
}

/**
 * Groups of cells a family offers, in the order it prefers them. Cells in one
 * group share a colour and are placed together or not at all, so a mirrored
 * pair never loses its twin.
 */
function familyGroups(family: PatternFamily, rng: Rng, version: DailyVersion): CellPosition[][] {
  const groups: CellPosition[][] = [];
  switch (family) {
    case "mirror": {
      // Cells on the left half, each with its twin across the middle.
      for (let i = 0; i < 40; i++) {
        const row = int(rng, BOARD_SIZE);
        const column = int(rng, BOARD_SIZE / 2);
        groups.push([
          { row, column },
          { row, column: LAST - column },
        ]);
      }
      break;
    }
    case "corners": {
      // A blob in each corner, grown outward from the corner cell.
      const corners = [
        { row: 0, column: 0, dr: 1, dc: 1 },
        { row: 0, column: LAST, dr: 1, dc: -1 },
        { row: LAST, column: 0, dr: -1, dc: 1 },
        { row: LAST, column: LAST, dr: -1, dc: -1 },
      ];
      for (let i = 0; i < 40; i++) {
        const corner = corners[i % 4];
        const depthRow = int(rng, 3);
        const depthColumn = int(rng, 3);
        groups.push([
          {
            row: corner.row + corner.dr * depthRow,
            column: corner.column + corner.dc * depthColumn,
          },
        ]);
      }
      break;
    }
    case "stairs": {
      // A two-cell-wide staircase down a diagonal, running either way.
      const descending = int(rng, 2) === 0;
      const offset = int(rng, 3) - 1;
      for (let step = 0; step < BOARD_SIZE; step++) {
        const base = step + offset;
        const columns = [base, base + 1].map((column) => (descending ? column : LAST - column));
        groups.push(
          columns
            .filter((column) => column >= 0 && column <= LAST)
            .map((column) => ({ row: step, column })),
        );
      }
      break;
    }
    case "rings": {
      // Cells on the outer ring and the ring inside it.
      for (let i = 0; i < 40; i++) {
        const ring = int(rng, 2) === 0 ? 0 : 2;
        const span = BOARD_SIZE - 2 * ring;
        const along = int(rng, span);
        const side = int(rng, 4);
        const far = ring + span - 1;
        const cell =
          side === 0
            ? { row: ring, column: ring + along }
            : side === 1
              ? { row: far, column: ring + along }
              : side === 2
                ? { row: ring + along, column: ring }
                : { row: ring + along, column: far };
        groups.push([cell]);
      }
      break;
    }
    case "islands": {
      // Small clumps and single blocks spread over the board. Clumps that
      // would touch one another are skipped when placed.
      for (let i = 0; i < 60; i++) {
        const size = CLUMP_SIZES[int(rng, CLUMP_SIZES.length)];
        const shapes = CLUMP_SHAPES[size];
        const shape = shapes[int(rng, shapes.length)];
        const row = int(rng, BOARD_SIZE);
        const column = int(rng, BOARD_SIZE);
        const cells = shape.map(([dr, dc]) => ({ row: row + dr, column: column + dc }));
        if (cells.every((cell) => cell.row <= LAST && cell.column <= LAST)) {
          groups.push(cells);
        }
      }
      break;
    }
    case "pillars": {
      groups.push(...pillarGroups(rng, version));
      break;
    }
  }
  return groups;
}

/**
 * The board a Daily starts on, and the family its pattern came from. Decided
 * by `rngState` alone. Plain blocks only, between `minBlocks` and `maxBlocks`,
 * and no row or column more than `maxLineFill` full.
 */
export function buildStartingPattern(
  rngState: number,
  version: DailyVersion,
): { family: PatternFamily; board: GridCell[][] } {
  const rng: Rng = { state: rngState };
  const { minBlocks, maxBlocks, maxLineFill } = version.pattern;
  const family = PATTERN_FAMILIES[int(rng, PATTERN_FAMILIES.length)];
  const target = minBlocks + int(rng, maxBlocks - minBlocks + 1);
  const board = createEmptyBoard();
  const rowFill = new Array<number>(BOARD_SIZE).fill(0);
  const columnFill = new Array<number>(BOARD_SIZE).fill(0);
  let placed = 0;

  /** Whether any of `cells` has a filled neighbour, corners included. */
  const touchesOthers = (cells: readonly CellPosition[]): boolean =>
    cells.some((cell) => {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const row = cell.row + dr;
          const column = cell.column + dc;
          if (row < 0 || row > LAST || column < 0 || column > LAST) continue;
          if (cells.some((own) => own.row === row && own.column === column)) continue;
          if (board[row][column].kind !== "empty") return true;
        }
      }
      return false;
    });

  const tryGroup = (group: readonly CellPosition[], colorId: string): boolean => {
    const cells = group.filter(
      (cell, index) =>
        group.findIndex((other) => other.row === cell.row && other.column === cell.column) ===
        index,
    );
    if (placed + cells.length > maxBlocks) return false;
    if (cells.some((cell) => board[cell.row][cell.column].kind !== "empty")) return false;
    if (family === "islands" && touchesOthers(cells)) return false;
    const rowAdd = new Array<number>(BOARD_SIZE).fill(0);
    const columnAdd = new Array<number>(BOARD_SIZE).fill(0);
    for (const cell of cells) {
      rowAdd[cell.row] += 1;
      columnAdd[cell.column] += 1;
    }
    for (let index = 0; index < BOARD_SIZE; index++) {
      if (rowFill[index] + rowAdd[index] > maxLineFill) return false;
      if (columnFill[index] + columnAdd[index] > maxLineFill) return false;
    }
    for (const cell of cells) {
      board[cell.row][cell.column] = { kind: "normal", colorId };
      rowFill[cell.row] += 1;
      columnFill[cell.column] += 1;
      placed += 1;
    }
    return true;
  };

  const familyColour = colour(rng);
  let clumpsPlaced = 0;
  for (const group of familyGroups(family, rng, version)) {
    // Pillars are sized to fit whole; every bar goes down.
    if (placed >= target && family !== "pillars") break;
    // Most of a pattern is one colour, with a few accents.
    if (tryGroup(group, int(rng, 3) === 0 ? colour(rng) : familyColour)) {
      clumpsPlaced += 1;
    }
  }

  // A family that ran out of room is topped up with scattered cells that keep
  // its shape: a mirrored twin, or a lone island. Islands need four clumps.
  const short = () => placed < minBlocks || (family === "islands" && clumpsPlaced < 4);
  for (let attempt = 0; family !== "pillars" && short() && attempt < 400; attempt++) {
    const row = int(rng, BOARD_SIZE);
    const column = int(rng, BOARD_SIZE);
    const group =
      family === "mirror"
        ? [
            { row, column },
            { row, column: LAST - column },
          ]
        : [{ row, column }];
    if (tryGroup(group, colour(rng))) {
      clumpsPlaced += 1;
    }
  }

  return { family, board };
}

export function buildStartingBoard(rngState: number, version: DailyVersion): GridCell[][] {
  return buildStartingPattern(rngState, version).board;
}

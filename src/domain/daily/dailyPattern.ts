import type { DailyVersion } from "../../config/daily";
import { PIECE_COLOR_IDS } from "../../config/balance";
import { BOARD_SIZE, createEmptyBoard } from "../board";
import type { GridCell } from "../gameTypes";
import type { CellPosition } from "../placement";
import { nextInt } from "../seededRandom";

export type PatternFamily = "mirror" | "corners" | "stairs" | "rings" | "turned";

export const PATTERN_FAMILIES: readonly PatternFamily[] = [
  "mirror",
  "corners",
  "stairs",
  "rings",
  "turned",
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

/**
 * Groups of cells a family offers, in the order it prefers them. Cells in one
 * group share a colour and are placed together or not at all, so a mirrored
 * pair never loses its twin.
 */
function familyGroups(family: PatternFamily, rng: Rng): CellPosition[][] {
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
    case "turned": {
      // Cells with their twin turned half a circle around the centre.
      for (let i = 0; i < 40; i++) {
        const row = int(rng, BOARD_SIZE);
        const column = int(rng, BOARD_SIZE);
        groups.push([
          { row, column },
          { row: LAST - row, column: LAST - column },
        ]);
      }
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

  const tryGroup = (group: readonly CellPosition[], colorId: string): boolean => {
    const cells = group.filter(
      (cell, index) =>
        group.findIndex((other) => other.row === cell.row && other.column === cell.column) ===
        index,
    );
    if (placed + cells.length > maxBlocks) return false;
    if (cells.some((cell) => board[cell.row][cell.column].kind !== "empty")) return false;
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
  for (const group of familyGroups(family, rng)) {
    if (placed >= target) break;
    // Most of a pattern is one colour, with a few accents.
    tryGroup(group, int(rng, 3) === 0 ? colour(rng) : familyColour);
  }

  // A family that ran out of room is topped up with scattered cells, keeping
  // the twin of each cell in the families that have one.
  for (let attempt = 0; placed < minBlocks && attempt < 400; attempt++) {
    const row = int(rng, BOARD_SIZE);
    const column = int(rng, BOARD_SIZE);
    const group =
      family === "mirror"
        ? [
            { row, column },
            { row, column: LAST - column },
          ]
        : family === "turned"
          ? [
              { row, column },
              { row: LAST - row, column: LAST - column },
            ]
          : [{ row, column }];
    tryGroup(group, colour(rng));
  }

  return { family, board };
}

export function buildStartingBoard(rngState: number, version: DailyVersion): GridCell[][] {
  return buildStartingPattern(rngState, version).board;
}

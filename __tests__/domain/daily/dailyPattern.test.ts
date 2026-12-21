import { PIECE_COLOR_IDS } from "../../../src/config/balance";
import { DAILY_VERSIONS } from "../../../src/config/daily";
import { buildStartingBoard, buildStartingPattern } from "../../../src/domain/daily/dailyPattern";
import { createInitialRngState } from "../../../src/domain/seededRandom";

const version = DAILY_VERSIONS[0];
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

  it("draws from at least four pattern families", () => {
    const families = new Set(seeds.map((seed) => buildStartingPattern(seed, version).family));
    expect(families.size).toBeGreaterThanOrEqual(4);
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
});

it("boards turned half a circle are symmetric about the centre", () => {
  for (const seed of seeds) {
    const { family, board } = buildStartingPattern(seed, version);
    if (family !== "turned") continue;
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        expect(board[row][column].kind).toBe(board[7 - row][7 - column].kind);
      }
    }
  }
});

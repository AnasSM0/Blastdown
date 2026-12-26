import type { GameState, GridCell, HandPiece } from "../../domain/gameTypes";
import type { CellPosition } from "../../domain/placement";
import type { TimerBadgePlacement } from "../../domain/selectors";

/** A fixed, scripted tutorial step. The board is a crafted illustration, or a
 *  board the player plays one piece on (steps 1, 2 and 4). Steps 3 and 4 teach
 *  the V2 fuse rules; the other messages are the exact copy from BUILD_SPEC.md §9. */
export type TutorialStep = {
  id: number;
  message: string;
  /** Extra screen-reader detail beyond the short on-screen message. */
  accessibilityHint: string;
  /** The board to display for this step. */
  grid: GridCell[][];
  badges: TimerBadgePlacement[];
  /** Cells to highlight as the focus of this step (nothing else is emphasized). */
  highlightCells: CellPosition[];
  /** When set, the player must place this hand onto the board to proceed (a
   *  played step); otherwise the step is explanatory. */
  interactiveHand?: HandPiece[];
  /** The fuses already on a played step's board, as the game keeps them. */
  activeTimers?: GameState["activeTimers"];
  /** The only cells a played step's piece may be dropped on (its origin).
   *  Left out, anywhere it fits (step 1). A rule of the tutorial screen only. */
  targetCells?: CellPosition[];
};

const SIZE = 8;

function emptyGrid(): GridCell[][] {
  return Array.from({ length: SIZE }, () =>
    Array.from({ length: SIZE }, (): GridCell => ({ kind: "empty" })),
  );
}

function fillRow(grid: GridCell[][], row: number, columns: number[], colorId: string): void {
  for (const column of columns) {
    grid[row][column] = { kind: "normal", colorId };
  }
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let value = from; value <= to; value++) {
    out.push(value);
  }
  return out;
}

/** Step 1 — interactive: the board is empty and the player places one block. */
function step1(): TutorialStep {
  return {
    id: 1,
    message: "Drag a block onto the board.",
    accessibilityHint: "Select the piece in the tray, then tap an empty cell to place it.",
    grid: emptyGrid(),
    badges: [],
    highlightCells: [],
    interactiveHand: [{ handId: "tut-1", shapeId: "single", colorId: "cyan", live: false }],
  };
}

/** Step 2 — played: a row one cell from clearing, and the block that fills it. */
function step2(): TutorialStep {
  const grid = emptyGrid();
  fillRow(grid, 3, range(0, 6), "amber");
  return {
    id: 2,
    message: "Complete a row or column to clear it.",
    accessibilityHint:
      "Row four is filled except the last cell. Place the block in that cell to clear the whole row.",
    grid,
    badges: [],
    highlightCells: [{ row: 3, column: 7 }],
    interactiveHand: [{ handId: "tut-2", shapeId: "single", colorId: "cyan", live: false }],
    targetCells: [{ row: 3, column: 7 }],
  };
}

/** Step 3 — one fuse piece with its countdown on the numbered cell. */
function step3(): TutorialStep {
  const grid = emptyGrid();
  grid[2][2] = { kind: "timed", colorId: "purple", pieceInstanceId: "tut-timed" };
  grid[2][3] = { kind: "timed", colorId: "purple", pieceInstanceId: "tut-timed" };
  grid[3][2] = { kind: "timed", colorId: "purple", pieceInstanceId: "tut-timed" };
  return {
    id: 3,
    message: "Some blocks carry a fuse.",
    accessibilityHint:
      "One cell of the piece shows how many moves are left. Here it reads five moves.",
    grid,
    badges: [
      {
        pieceId: "tut-timed",
        position: { row: 2, column: 2 },
        remainingTurns: 5,
        colorId: "purple",
      },
    ],
    highlightCells: [
      { row: 2, column: 2 },
      { row: 2, column: 3 },
      { row: 3, column: 2 },
    ],
  };
}

/** Moves left on step 4's fuse. Three, so clearing it earns the game's own
 *  "DEFUSED": at one it would say "CLUTCH!", which is not the lesson. The game
 *  defuses before it counts down, so the number shown is the number praised. */
const STEP_4_FUSE = 3;

/** Step 4 — played: a fuse piece whose numbered cell is in a nearly full row,
 *  and the block that completes the row. */
function step4(): TutorialStep {
  const grid = emptyGrid();
  fillRow(grid, 5, range(0, 5), "cyan");
  for (const row of [5, 6, 7]) {
    grid[row][6] = { kind: "timed", colorId: "amber", pieceInstanceId: "tut-urgent" };
  }
  return {
    id: 4,
    message: "Clear the numbered block before it reaches zero.",
    accessibilityHint:
      "This piece has three moves left. Place the block to complete the row of its numbered cell: that defuses the whole piece, and the rest of it stays as ordinary blocks.",
    grid,
    badges: [
      {
        pieceId: "tut-urgent",
        position: { row: 5, column: 6 },
        remainingTurns: STEP_4_FUSE,
        colorId: "amber",
      },
    ],
    highlightCells: [{ row: 5, column: 7 }],
    interactiveHand: [{ handId: "tut-4", shapeId: "single", colorId: "cyan", live: false }],
    activeTimers: {
      "tut-urgent": {
        id: "tut-urgent",
        shapeId: "line3v",
        remainingTurns: STEP_4_FUSE,
        placedOnTurn: 0,
        colorId: "amber",
        core: { row: 5, column: 6 },
      },
    },
    targetCells: [{ row: 5, column: 7 }],
  };
}

/** Step 5 — rubble left behind by an expired piece. */
function step5(): TutorialStep {
  const grid = emptyGrid();
  grid[4][3] = { kind: "rubble", explosionId: "tut-boom" };
  grid[4][4] = { kind: "rubble", explosionId: "tut-boom" };
  grid[5][4] = { kind: "rubble", explosionId: "tut-boom" };
  return {
    id: 5,
    message: "Expired pieces create rubble.",
    accessibilityHint:
      "When a countdown reaches zero the piece expires and leaves rubble, which blocks placement.",
    grid,
    badges: [],
    highlightCells: [
      { row: 4, column: 3 },
      { row: 4, column: 4 },
      { row: 5, column: 4 },
    ],
  };
}

/** Step 6 — rubble inside a nearly complete row that a line clear repairs. */
function step6(): TutorialStep {
  const grid = emptyGrid();
  fillRow(grid, 1, range(0, 5), "cyan");
  grid[1][6] = { kind: "rubble", explosionId: "tut-fix" };
  return {
    id: 6,
    message: "Complete its row or column to repair the board.",
    accessibilityHint:
      "Clearing a line that contains rubble removes the rubble too, repairing the board.",
    grid,
    badges: [],
    highlightCells: [
      { row: 1, column: 6 },
      { row: 1, column: 7 },
    ],
  };
}

export function tutorialSteps(): TutorialStep[] {
  return [step1(), step2(), step3(), step4(), step5(), step6()];
}

export const TUTORIAL_STEP_COUNT = 6;

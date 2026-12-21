import { BOARD_SIZE } from "../board";
import type { GameEvent } from "../events";
import { createDailyGameState, placePiece } from "../game";
import type { GameState, GridCell, HandPiece } from "../gameTypes";
import { clearLines, detectCompletedLines } from "../lineClearing";
import { applyPlacement, isValidPlacement, type CellPosition } from "../placement";
import { getShapeById, type ShapeDefinition } from "../shapes";
import type { DailyPuzzle } from "./dailyCandidate";

type Grid = readonly (readonly GridCell[])[];

export type DailyPlayResult = { allPlaced: boolean; score: number };

function shapeOf(piece: HandPiece): ShapeDefinition {
  const shape = getShapeById(piece.shapeId);
  if (!shape) {
    throw new Error(`Unknown shape ${piece.shapeId}`);
  }
  return shape;
}

function placementsFor(grid: Grid, shape: ShapeDefinition): number {
  let count = 0;
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let column = 0; column < BOARD_SIZE; column++) {
      if (isValidPlacement(grid, shape, { row, column })) {
        count += 1;
      }
    }
  }
  return count;
}

type Rating = { fits: number; cleared: number; open: number };

function better(a: Rating, b: Rating): boolean {
  if (a.fits !== b.fits) return a.fits > b.fits;
  if (a.cleared !== b.cleared) return a.cleared > b.cleared;
  return a.open > b.open;
}

/**
 * The test player's choice: the move after which the most of the pieces still
 * to place fit somewhere, then the one that clears the most lines, then the
 * one that leaves the most placements open. The pieces still to place are the
 * rest of the hand, or the next hand once this is the hand's last piece. Ties
 * go to the earliest piece, row and column. It never uses a power-up.
 */
function chooseMove(
  state: GameState,
  nextHand: readonly HandPiece[],
): { handId: string; origin: CellPosition } | null {
  let best: { handId: string; origin: CellPosition; rating: Rating } | null = null;
  for (const piece of state.hand) {
    const shape = shapeOf(piece);
    const rest = state.hand.filter((other) => other.handId !== piece.handId);
    const following = (rest.length > 0 ? rest : nextHand).map(shapeOf);
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let column = 0; column < BOARD_SIZE; column++) {
        const origin = { row, column };
        if (!isValidPlacement(state.grid, shape, origin)) continue;
        const placed = applyPlacement(state.grid, shape, origin, piece.colorId);
        const { rows, columns } = detectCompletedLines(placed);
        const after = rows.length + columns.length > 0 ? clearLines(placed, rows, columns) : placed;
        let fits = 0;
        let open = 0;
        for (const next of following) {
          const count = placementsFor(after, next);
          open += count;
          if (count > 0) fits += 1;
        }
        const rating = { fits, cleared: rows.length + columns.length, open };
        if (!best || better(rating, best.rating)) {
          best = { handId: piece.handId, origin, rating };
        }
      }
    }
  }
  return best && { handId: best.handId, origin: best.origin };
}

/** Play a candidate puzzle to its end with the test player, keeping every event. */
export function playDailyPuzzleMoves(puzzle: Omit<DailyPuzzle, "verified">): {
  state: GameState;
  events: GameEvent[];
  result: DailyPlayResult;
} {
  let state = createDailyGameState({ ...puzzle, verified: true }, true, 0);
  const events: GameEvent[] = [];
  const pieceCount = puzzle.hands.length * (puzzle.hands[0]?.length ?? 0);
  for (let move = 0; move < pieceCount && state.status === "playing"; move++) {
    const nextHand = puzzle.hands[state.handRefills] ?? [];
    const choice = chooseMove(state, nextHand);
    if (!choice) break;
    const turn = placePiece(state, choice.handId, choice.origin, move + 1);
    state = turn.state;
    events.push(...turn.events);
  }
  return {
    state,
    events,
    result: { allPlaced: state.piecesPlaced === pieceCount, score: state.score },
  };
}

/** Whether the test player places every piece of a candidate, and its score. */
export function playDailyPuzzle(puzzle: Omit<DailyPuzzle, "verified">): DailyPlayResult {
  return playDailyPuzzleMoves(puzzle).result;
}

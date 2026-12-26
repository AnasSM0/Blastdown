import { COMBO_WINDOW } from "../config/balance";
import { dailyVersionById } from "../config/daily";
import {
  defuseLimit,
  freeDefuseLimit,
  freeFreezeLimit,
  freeUndoLimit,
  freezeLimit,
  undoLimit,
} from "./powerUpLimits";
import type { ActiveTimedPiece, GameState } from "./gameTypes";
import type { CellPosition } from "./placement";
import { applyPlacement, isValidPlacement } from "./placement";
import { getShapeById } from "./shapes";
import type { ShapeDefinition } from "./shapes";
import { detectCompletedLines } from "./lineClearing";
import { startingCountdownForTurn } from "./timers";

export type TimerBadgePlacement = {
  pieceId: string;
  position: CellPosition;
  remainingTurns: number;
  colorId: string;
};

/** One badge per active timed piece, on its numbered cell: the cell that
 *  defuses the piece when it is cleared. */
export function getTimerBadgePlacements(state: GameState): TimerBadgePlacement[] {
  return Object.values(state.activeTimers).map((timer) => ({
    pieceId: timer.id,
    position: timer.core,
    remainingTurns: timer.remainingTurns,
    colorId: timer.colorId,
  }));
}

/** The countdown a fuse piece would start with if it were placed next. */
export function getNextFuseCountdown(state: GameState): number {
  return startingCountdownForTurn(state.turn + 1);
}

/** Placements without a clear the current combo can still survive. */
export function getComboMovesLeft(state: GameState): number {
  return state.combo > 0 ? COMBO_WINDOW - 1 - state.placementsSinceClear : 0;
}

export type PlacementPreview = {
  valid: boolean;
  /** In-bounds ghost cells of the shape at the origin. */
  cells: CellPosition[];
  /** In-bounds ghost cells overlapping an occupied or rubble cell. */
  conflictCells: CellPosition[];
  /** Lines that the authoritative placement would clear, without resolving the
   *  turn or changing any gameplay state. */
  clear: PlacementClearPrediction;
};

export type PlacementClearPrediction = {
  rows: number[];
  columns: number[];
  /** Deduplicated union of every cell in the completed rows and columns. */
  cells: CellPosition[];
  /** Cells where a predicted row and column cross. */
  intersections: CellPosition[];
};

function emptyClearPrediction(): PlacementClearPrediction {
  return { rows: [], columns: [], cells: [], intersections: [] };
}

function invalidPlacementPreview(): PlacementPreview {
  return { valid: false, cells: [], conflictCells: [], clear: emptyClearPrediction() };
}

function predictForShape(
  state: GameState,
  shape: ShapeDefinition,
  colorId: string,
  origin: CellPosition,
): PlacementPreview {
  const cells: CellPosition[] = [];
  const conflictCells: CellPosition[] = [];

  for (const shapeCell of shape.cells) {
    const row = origin.row + shapeCell.row;
    const column = origin.column + shapeCell.column;
    if (row < 0 || row >= state.grid.length || column < 0 || column >= state.grid.length) {
      continue;
    }
    const position = { row, column };
    cells.push(position);
    if (state.grid[row][column].kind !== "empty") {
      conflictCells.push(position);
    }
  }

  // This is the same legality authority used by the real domain transaction.
  // The loops above only collect presentation cells and do not decide validity.
  const valid = isValidPlacement(state.grid, shape, origin);
  if (!valid) {
    return { valid, cells, conflictCells, clear: emptyClearPrediction() };
  }

  // Applying to a cloned grid and running the authoritative detector predicts
  // the pre-clear result without advancing RNG, timers, score, events, or turn.
  const placedGrid = applyPlacement(state.grid, shape, origin, colorId);
  const { rows, columns } = detectCompletedLines(placedGrid);
  const rowSet = new Set(rows);
  const columnSet = new Set(columns);
  const clearCells: CellPosition[] = [];
  const intersections: CellPosition[] = [];

  for (let row = 0; row < placedGrid.length; row++) {
    for (let column = 0; column < placedGrid[row].length; column++) {
      if (rowSet.has(row) || columnSet.has(column)) {
        clearCells.push({ row, column });
      }
      if (rowSet.has(row) && columnSet.has(column)) {
        intersections.push({ row, column });
      }
    }
  }

  return {
    valid,
    cells,
    conflictCells,
    clear: { rows, columns, cells: clearCells, intersections },
  };
}

/** Preview of placing `shapeId` at `origin` — presentation data only; the
 *  validity rule itself stays in src/domain/placement.ts semantics. */
export function getPlacementPreview(
  state: GameState,
  shapeId: string,
  origin: CellPosition,
): PlacementPreview {
  const shape = getShapeById(shapeId);
  if (!shape) {
    return invalidPlacementPreview();
  }
  return predictForShape(state, shape, "preview", origin);
}

/** Predict a placement for the exact hand identity the user is manipulating.
 *  This is the UI's canonical pre-clear contract: it delegates both legality
 *  and completed-line detection to the same pure domain functions as placement. */
export function getPlacementPrediction(
  state: GameState,
  handId: string,
  origin: CellPosition,
): PlacementPreview {
  if (state.status !== "playing") {
    return invalidPlacementPreview();
  }
  const handPiece = state.hand.find((piece) => piece.handId === handId);
  if (!handPiece) {
    return invalidPlacementPreview();
  }
  const shape = getShapeById(handPiece.shapeId);
  if (!shape) {
    return invalidPlacementPreview();
  }
  return predictForShape(state, shape, handPiece.colorId, origin);
}

/** The active timed piece a rewarded defuse would target: lowest remaining
 *  timer, ties broken by earliest placement. Mirrors `applyRewardedDefuse`'s
 *  choice exactly so the confirmation UI can name the piece without re-deriving
 *  the rule. Null when no active timers exist. */
export function getRewardedDefuseTarget(state: GameState): ActiveTimedPiece | null {
  const timers = Object.values(state.activeTimers);
  if (timers.length === 0) {
    return null;
  }
  return timers.reduce((lowest, timer) =>
    timer.remainingTurns < lowest.remainingTurns ||
    (timer.remainingTurns === lowest.remainingTurns && timer.placedOnTurn < lowest.placedOnTurn)
      ? timer
      : lowest,
  );
}

/** True when a rewarded freeze may be activated now (guards the freeze button
 *  against re-activation while active or once the per-run cap is hit). Mirrors
 *  `activateFreeze`'s precondition. */
export function canActivateFreeze(state: GameState): boolean {
  return (
    state.status === "playing" &&
    state.freezeTurnsRemaining === 0 &&
    state.rewardedFreezeUses < freezeLimit(state) &&
    Object.keys(state.activeTimers).length > 0
  );
}

/** Freezes the player can still use in this run. */
export function getFreezesLeft(state: GameState): number {
  return Math.max(0, freezeLimit(state) - state.rewardedFreezeUses);
}

/** Defuses the player can still use in this run. */
export function getDefusesLeft(state: GameState): number {
  return Math.max(0, defuseLimit(state) - state.rewardedDefuseUses);
}

/** True when an undo may be applied now: the run is live, the last placement
 *  can be taken back and an undo is left. Mirrors `undoLastMove`. */
export function canUndo(state: GameState): boolean {
  return state.status === "playing" && state.undo !== null && undosLeft(state) > 0;
}

/** Undos the player can still use in this run, free and rewarded. */
export function undosLeft(state: GameState): number {
  return Math.max(0, undoLimit(state) - state.undoUses);
}

/** Why Undo cannot be used now, in the words its button shows, or null. */
export function undoBlockReason(state: GameState): string | null {
  if (undosLeft(state) <= 0) {
    return "NONE LEFT";
  }
  return canUndo(state) ? null : "NO MOVE";
}

/** True while the run's free freeze is unspent; later ones need a reward. */
export function nextFreezeIsFree(state: GameState): boolean {
  return state.rewardedFreezeUses < freeFreezeLimit(state);
}

/** True while the run's free defuse is unspent; later ones need a reward. */
export function nextDefuseIsFree(state: GameState): boolean {
  return state.rewardedDefuseUses < freeDefuseLimit(state);
}

/** True while the run's free undo is unspent; later ones need a reward. */
export function nextUndoIsFree(state: GameState): boolean {
  return state.undoUses < freeUndoLimit(state);
}

/**
 * A turn number for the screen that only ever moves forward. `turn` goes back
 * by one on an undo, so hooks that tell turns apart by it would see the move
 * that follows as one they already showed, and skip its effect, sound and
 * score count. Each undo moves this on by one and the replayed move by one
 * more: `turn + 2 * undoUses`.
 */
export function presentationTurn(state: GameState): number {
  return state.turn + 2 * state.undoUses;
}

/** Why Freeze or Defuse cannot be used now, in the words the button shows, or
 *  null when the rules allow it. Both act on a lit fuse. */
export function powerUpBlockReason(usesLeft: number, hasFuse: boolean): string | null {
  if (usesLeft <= 0) {
    return "NONE LEFT";
  }
  return hasFuse ? null : "NO FUSE";
}

/** True when a rewarded defuse may be applied now. Mirrors
 *  `applyRewardedDefuse`'s precondition (§6.17: not offered with no timers). */
export function canApplyRewardedDefuse(state: GameState): boolean {
  return (
    state.status === "playing" &&
    state.rewardedDefuseUses < defuseLimit(state) &&
    Object.keys(state.activeTimers).length > 0
  );
}

/** @deprecated Dormant legacy selector; V1 has no Revive offer.
 * True when the one-per-run rewarded revive is still available from the
 *  game-over state. Mirrors `applyRevive`'s precondition. */
export function canRevive(state: GameState): boolean {
  return state.status === "gameOver" && !state.reviveUsed && !state.daily;
}

/** True for a Daily try, scored or practice. */
export function isDaily(state: GameState): boolean {
  return state.daily !== undefined;
}

/** Pieces of a Daily's deal not yet placed; 0 outside a Daily. Goes back up on an undo. */
export function dailyPiecesLeft(state: GameState): number {
  const version = state.daily ? dailyVersionById(state.daily.versionId) : undefined;
  if (!version) {
    return 0;
  }
  return Math.max(0, version.handCount * version.handSize - state.piecesPlaced);
}

/** A Daily's own star scores; undefined for a normal run. */
export function dailyStarTargets(state: GameState): readonly [number, number, number] | undefined {
  return state.daily ? dailyVersionById(state.daily.versionId)?.starScores : undefined;
}

/** True when the run's power-ups come free, with no advertisement: a Daily. */
export function powerUpsAreFree(state: GameState): boolean {
  return isDaily(state);
}

import type { CellPosition } from "../domain/placement";

/** Presentation-only interaction values approved for the B-07 tactile pass. */
export const PICKUP_LIFT_PX = 4;
export const PICKUP_SCALE = 1.06;
export const PICKUP_MS = 120;
/** The held piece looks solid over a good landing and faded over a bad one. */
export const DRAG_GHOST_OPACITY = 0.85;
export const DRAG_GHOST_INVALID_OPACITY = 0.4;
/** How long the board shows where a tapped piece does not fit. */
export const INVALID_PREVIEW_MS = 180;
export const PLACEMENT_START_SCALE = 0.85;
export const PLACEMENT_SETTLE_MS = 200;
export const PLACEMENT_CELL_STAGGER_MS = 18;
export const REFILL_SLOT_STAGGER_MS = 55;
export const DRAG_HYSTERESIS_RATIO = 0.12;

/** Moments in milliseconds and the size at each. */
export type SizeCurve = readonly (readonly [at: number, size: number])[];

/** A lifted piece grows from its tray size, a little past full, and settles. */
export const LIFT_SCALES: SizeCurve = [
  [0, 0.66],
  [70, 1.12],
  [140, 0.98],
  [200, 1.03],
];
/** A new piece pops into its tray slot. */
export const REFILL_POP_SIZES: SizeCurve = [
  [0, 0],
  [120, 1.16],
  [200, 0.95],
  [270, 1],
];
export const REFILL_POP_MS = 270;

/** The size as a function of an animated value that runs from 0 to 1. */
export function sizeRange(curve: SizeCurve): { inputRange: number[]; outputRange: number[] } {
  const last = curve[curve.length - 1][0];
  return {
    inputRange: curve.map(([at]) => at / last),
    outputRange: curve.map(([, size]) => size),
  };
}

/** Radians. */
export const LEAN_LIMIT = 0.2;
export type Lean = { speed: number; lean: number };

/** One frame of a held piece leaning into its sideways movement. `speed` is what
 *  the finger has moved lately, in points. */
export function nextLean({ speed, lean }: Lean): Lean {
  const wanted = clamp(speed * 0.016, -LEAN_LIMIT, LEAN_LIMIT);
  return { speed: speed * 0.84, lean: lean + (wanted - lean) * 0.22 };
}

/** The middle of a tray slot in the window, and how large its blocks are there. */
export type TrayHome = { x: number; y: number; cellSize: number };

/** A refused piece glides back, and shakes its head as it arrives. */
export const RETURN_GLIDE_MS = 220;
export const RETURN_SHAKE_AT_MS = 160;
export const RETURN_SHAKE_MS = 200;
export const RETURN_TOTAL_MS = RETURN_SHAKE_AT_MS + RETURN_SHAKE_MS;

/** How far the piece stands aside, in points, as the shake goes from 0 to 1. */
export function returnShake(progress: number): number {
  return Math.sin((progress * RETURN_SHAKE_MS) / 22) * 5 * (1 - progress);
}

const TRAY_MIN_SLOT = 58;
const TRAY_MAX_SLOT = 72;
const TRAY_MIN_GAP = 8;
const TRAY_MAX_GAP = 12;
const TRAY_CELL_RATIO = 0.72;
const TRAY_INSET = 10;
const TRAY_CELL_GAP = 2;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export type ShapeBounds = { maxRow: number; maxColumn: number };

export type TrayMetrics = {
  slotSize: number;
  gap: number;
  singleCellSize: number;
  cellGap: number;
  shapeCellSize: (bounds: ShapeBounds) => number;
};

/**
 * Size the three stable tray slots from measured space and the board's actual
 * cell geometry. A single remains visually substantial (72% of a board cell),
 * while larger shapes shrink only as much as required to fit the same slot.
 */
export function trayMetrics(boardCellSize: number, availableWidth: number): TrayMetrics {
  const safeCell = boardCellSize > 0 ? boardCellSize : 36;
  const safeWidth = availableWidth > 0 ? availableWidth : 320;
  const gap = clamp(safeWidth * 0.035, TRAY_MIN_GAP, TRAY_MAX_GAP);
  const widthLimitedSlot = Math.max(0, (safeWidth - gap * 2) / 3);
  const slotSize = Math.min(clamp(safeCell * 1.7, TRAY_MIN_SLOT, TRAY_MAX_SLOT), widthLimitedSlot);
  const singleCellSize = Math.min(safeCell * TRAY_CELL_RATIO, slotSize - TRAY_INSET * 2);

  return {
    slotSize,
    gap,
    singleCellSize,
    cellGap: TRAY_CELL_GAP,
    shapeCellSize: ({ maxRow, maxColumn }) => {
      const longestSide = Math.max(maxRow, maxColumn) + 1;
      const fit = (slotSize - TRAY_INSET * 2 - (longestSide - 1) * TRAY_CELL_GAP) / longestSide;
      return Math.max(8, Math.min(singleCellSize, fit));
    },
  };
}

/** Cell-derived lift: enough thumb clearance without turning into device pixels. */
export function dragLiftForCell(cellSize: number): number {
  return clamp(cellSize * 0.8, 20, 40);
}

export type PlacementSettleStep = {
  cell: CellPosition;
  delayMs: number;
  durationMs: number;
};

/** Row-major order makes a multi-cell settle deterministic across renderers. */
export function placementSettlePlan(
  cells: readonly CellPosition[],
  reducedMotion: boolean,
): PlacementSettleStep[] {
  return [...cells]
    .sort((a, b) => a.row - b.row || a.column - b.column)
    .map((cell, index) => {
      const delayMs = reducedMotion ? 0 : index * PLACEMENT_CELL_STAGGER_MS;
      return {
        cell,
        delayMs,
        durationMs: reducedMotion ? 0 : Math.max(0, PLACEMENT_SETTLE_MS - delayMs),
      };
    });
}

/** Refill is informative but never a gameplay gate; these are animation values only. */
export function refillPlanForSlot(
  slot: number,
  reducedMotion: boolean,
): { delayMs: number; durationMs: number } {
  if (reducedMotion) {
    return { delayMs: 0, durationMs: 0 };
  }
  return { delayMs: Math.max(0, slot) * REFILL_SLOT_STAGGER_MS, durationMs: REFILL_POP_MS };
}

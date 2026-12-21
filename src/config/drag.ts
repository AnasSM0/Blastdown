/** Dragging a piece over the board. */

/** The shortest time between two ticks as the landing locks onto new spots.
 *  A fast drag across many cells gives fewer ticks, never a queue of them. */
export const HOVER_TICK_MIN_GAP_MS = 45;

/** The held block over the grid: see-through enough that the landing under it
 *  reads (build 27 on the emulator: at 0.85 it hid the landing). */
export const DRAG_GHOST_OVER_BOARD_OPACITY = 0.6;

/** The landing on the grid while a block is held: a see-through copy of the
 *  block in the piece's colour, with a full-colour edge. */
export const LANDING_FILL_OPACITY = 0.45;
export const LANDING_EDGE_WIDTH = 2;

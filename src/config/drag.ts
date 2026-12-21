/** Dragging a piece over the board. */

/** The shortest time between two ticks as the landing locks onto new spots.
 *  A fast drag across many cells gives fewer ticks, never a queue of them. */
export const HOVER_TICK_MIN_GAP_MS = 45;

/** The held block over the grid. With the faint landing of build 27 it had to
 *  be 0.6 for the landing to show through; with the see-through block landing
 *  (build 28), 0.6 muddled the two where they overlap and 0.8 reads cleanly. */
export const DRAG_GHOST_OVER_BOARD_OPACITY = 0.8;

/** The landing on the grid while a block is held: a see-through copy of the
 *  block in the piece's colour, with a full-colour edge. */
export const LANDING_FILL_OPACITY = 0.45;
export const LANDING_EDGE_WIDTH = 2;

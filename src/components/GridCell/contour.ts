/** Which sides of a timed cell sit on the outer boundary of its piece — a side
 *  is a boundary when its neighbor is not part of the same timed piece. Drives
 *  the piece contour. Computed by the board from existing piece metadata. */
export type CellEdges = {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
  /** Inside corners: the piece goes on along both sides here but not diagonally,
   *  so two rims meet at this point and neither belongs to this cell. */
  inner?: { topLeft: boolean; topRight: boolean; bottomRight: boolean; bottomLeft: boolean };
};

/** The same sides and inside corners packed into one number, so the prop is a primitive and a
 *  cell can be memoized (a fresh `CellEdges` object every render would defeat
 *  `memo` on every timed cell).
 *
 *  A leaf module on purpose: the cinematic renderer needs the bitmask to trace a
 *  piece silhouette, and importing it from the component would pull GridCell,
 *  BlockSurface and RubbleSurface into the Skia module graph for a few integers. */
export const CONTOUR_TOP = 1;
export const CONTOUR_RIGHT = 2;
export const CONTOUR_BOTTOM = 4;
export const CONTOUR_LEFT = 8;
export const CONTOUR_INNER_TOP_LEFT = 16;
export const CONTOUR_INNER_TOP_RIGHT = 32;
export const CONTOUR_INNER_BOTTOM_RIGHT = 64;
export const CONTOUR_INNER_BOTTOM_LEFT = 128;

export function contourMaskOf(edges: CellEdges): number {
  return (
    (edges.top ? CONTOUR_TOP : 0) |
    (edges.right ? CONTOUR_RIGHT : 0) |
    (edges.bottom ? CONTOUR_BOTTOM : 0) |
    (edges.left ? CONTOUR_LEFT : 0) |
    (edges.inner?.topLeft ? CONTOUR_INNER_TOP_LEFT : 0) |
    (edges.inner?.topRight ? CONTOUR_INNER_TOP_RIGHT : 0) |
    (edges.inner?.bottomRight ? CONTOUR_INNER_BOTTOM_RIGHT : 0) |
    (edges.inner?.bottomLeft ? CONTOUR_INNER_BOTTOM_LEFT : 0)
  );
}

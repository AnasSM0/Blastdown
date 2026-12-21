import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { View } from "react-native";

import type { DragGhostHandle } from "../components/DragGhost";
import { BOARD_CONTENT_INSET } from "../components/GameBoard";
import { BOARD_SIZE } from "../domain/board";
import type { HandPiece } from "../domain/gameTypes";
import type { CellPosition } from "../domain/placement";
import { getShapeById } from "../domain/shapes";
import { stableDragOriginFromFinger, type BoardLayout, type Point } from "../ui/boardGeometry";
import { dragLiftForCell, type TrayHome } from "../ui/pieceInteraction";
import { spacing } from "../ui/theme";
import type { PlacementPreview } from "../domain/selectors";
import type { PlacementIntent } from "./useGameController";

export type DragState = {
  id: number;
  handId: string;
  intent: PlacementIntent;
  shapeId: string;
  colorId: string;
  live: boolean;
  startX: number;
  startY: number;
  home: TrayHome;
  visualLift: number;
};

type ShapeBounds = { maxRow: number; maxColumn: number };

/** Cached shape bounds.
 *
 *  A shape's bounds never change — the catalogue is static — but this ran on
 *  every pointer move of every drag, allocating two intermediate arrays (from
 *  the two `map`s) plus the bounds object each time, and spreading them into
 *  `Math.max`. That is roughly sixty allocations a second of values that were
 *  identical every time, on the one code path that has to stay ahead of a
 *  finger. There are about twelve shapes, so the cache is bounded by the
 *  catalogue and never needs clearing.
 *
 *  A plain loop rather than `map` + spread: no intermediate arrays, and no
 *  argument-count limit if a larger shape is ever added. */
const shapeBoundsCache = new Map<string, ShapeBounds | null>();

function shapeBoundsFor(shapeId: string): ShapeBounds | null {
  const cached = shapeBoundsCache.get(shapeId);
  if (cached !== undefined) {
    return cached;
  }
  const shape = getShapeById(shapeId);
  let bounds: ShapeBounds | null = null;
  if (shape) {
    let maxRow = 0;
    let maxColumn = 0;
    for (const cell of shape.cells) {
      if (cell.row > maxRow) {
        maxRow = cell.row;
      }
      if (cell.column > maxColumn) {
        maxColumn = cell.column;
      }
    }
    bounds = { maxRow, maxColumn };
  }
  shapeBoundsCache.set(shapeId, bounds);
  return bounds;
}

/** What a drag needs from the run it places into. */
export type PieceDragController = {
  state: { hand: readonly HandPiece[] };
  createPlacementIntent: (handId: string) => PlacementIntent | null;
  clearSelection: () => void;
  place: (intent: PlacementIntent, origin: CellPosition) => boolean;
  previewFor: (intent: PlacementIntent, origin: CellPosition) => PlacementPreview | null;
};

type PieceDragOptions = {
  /** The current controller, read when a gesture callback runs. */
  controllerRef: RefObject<PieceDragController>;
  /** True while something other than a drag owns the screen. */
  locked: boolean;
  /** Size of one board cell, in points. A drag cannot start before it is known. */
  cellSize: number;
  /** Test seam: a fixed board is taken to sit at the window's origin. */
  boardSize?: number;
  /** A drag has begun: drop any tap preview. */
  onStart?: () => void;
  /** The piece was let go where it cannot land. `onBoard` is false for a drop
   *  outside the board. */
  onRejected?: (onBoard: boolean) => void;
  /** The landing has moved to a new spot where the piece fits, the first one
   *  included. Called from the gesture, never from a render. */
  onLock?: (origin: CellPosition) => void;
};

/** Dragging a piece from the tray onto the board. The game screen and the
 *  tutorial share it, so a piece behaves the same in both. */
export function usePieceDrag({
  controllerRef,
  locked,
  cellSize,
  boardSize,
  onStart,
  onRejected,
  onLock,
}: PieceDragOptions) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dragOrigin, setDragOrigin] = useState<CellPosition | null>(null);
  const [returning, setReturning] = useState(false);

  const boardRef = useRef<View>(null);
  const ghostRef = useRef<DragGhostHandle>(null);
  const boardLayoutRef = useRef<BoardLayout | null>(null);
  const cellSizeRef = useRef(cellSize);
  const lastDragOriginRef = useRef<CellPosition | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const visibleDragIdRef = useRef<number | null>(null);
  const dragSequenceRef = useRef(0);
  const dragFinalizedRef = useRef(false);
  const onStartRef = useRef(onStart);
  const onRejectedRef = useRef(onRejected);
  const onLockRef = useRef(onLock);
  useEffect(() => {
    cellSizeRef.current = cellSize;
    onStartRef.current = onStart;
    onRejectedRef.current = onRejected;
    onLockRef.current = onLock;
  });

  const measureBoard = useCallback(() => {
    const captureLayout = (x: number, y: number) => {
      const size = cellSizeRef.current;
      if (size <= 0) {
        boardLayoutRef.current = null;
        return;
      }
      boardLayoutRef.current = {
        contentLeft: x + BOARD_CONTENT_INSET,
        contentTop: y + BOARD_CONTENT_INSET,
        cellSize: size,
        pitch: size + spacing.gridGutter,
        size: BOARD_SIZE,
      };
    };
    // A fixed board size is the existing isolated-test seam. Jest has no native
    // window measurement, so anchor that synthetic board at the window origin;
    // production always takes the measured branch below.
    if (boardSize !== undefined) {
      captureLayout(0, 0);
      return;
    }
    boardRef.current?.measureInWindow((x, y, _width, _height) => captureLayout(x, y));
  }, [boardSize]);

  const originForPoint = useCallback(
    (
      shapeId: string,
      point: Point,
      visualLift: number,
      previous: CellPosition | null,
    ): CellPosition | null => {
      const layout = boardLayoutRef.current;
      const bounds = shapeBoundsFor(shapeId);
      if (!layout || !bounds) {
        return null;
      }
      return stableDragOriginFromFinger(point, bounds, visualLift, layout, previous);
    },
    [],
  );

  const handleDragStart = useCallback(
    (handId: string, point: Point, home: TrayHome) => {
      const activeController = controllerRef.current;
      const piece = activeController.state.hand.find((candidate) => candidate.handId === handId);
      const intent = activeController.createPlacementIntent(handId);
      if (locked || dragRef.current !== null || !piece || !intent || cellSizeRef.current <= 0) {
        return;
      }
      activeController.clearSelection();
      onStartRef.current?.();
      measureBoard();
      lastDragOriginRef.current = null;
      setDragOrigin(null);
      dragFinalizedRef.current = false;
      const visualLift = dragLiftForCell(cellSizeRef.current);
      const nextDrag: DragState = {
        id: ++dragSequenceRef.current,
        handId,
        intent,
        shapeId: piece.shapeId,
        colorId: piece.colorId,
        live: piece.live,
        startX: point.x,
        startY: point.y,
        home,
        visualLift,
      };
      dragRef.current = nextDrag;
      visibleDragIdRef.current = nextDrag.id;
      setReturning(false);
      setDrag(nextDrag);
    },
    [controllerRef, locked, measureBoard],
  );

  const handleDragMove = useCallback(
    (handId: string, point: Point) => {
      const activeDrag = dragRef.current;
      if (!activeDrag || activeDrag.handId !== handId || dragFinalizedRef.current) {
        return;
      }
      const last = lastDragOriginRef.current;
      const origin = originForPoint(activeDrag.shapeId, point, activeDrag.visualLift, last);
      // The held block follows the finger smoothly; the board's landing is
      // what jumps from cell to cell.
      ghostRef.current?.moveTo(point.x, point.y, point.x, origin !== null);
      const changed =
        (origin === null) !== (last === null) ||
        (origin !== null &&
          last !== null &&
          (origin.row !== last.row || origin.column !== last.column));
      if (changed) {
        lastDragOriginRef.current = origin;
        setDragOrigin(origin);
        if (origin && controllerRef.current.previewFor(activeDrag.intent, origin)?.valid) {
          onLockRef.current?.(origin);
        }
      }
    },
    [controllerRef, originForPoint],
  );

  const clearDrag = useCallback((expectedId?: number) => {
    if (expectedId !== undefined && visibleDragIdRef.current !== expectedId) {
      return;
    }
    visibleDragIdRef.current = null;
    dragRef.current = null;
    dragFinalizedRef.current = false;
    setDrag(null);
    setDragOrigin(null);
    setReturning(false);
    lastDragOriginRef.current = null;
  }, []);

  const handleDragEnd = useCallback(
    (handId: string, point: Point) => {
      const activeDrag = dragRef.current;
      // Native gesture completion can be delivered twice around cancellation /
      // unmount edges. Consume the logical finalize synchronously so the second
      // delivery produces neither a turn nor duplicate imperative feedback.
      if (!activeDrag || activeDrag.handId !== handId || dragFinalizedRef.current) {
        return;
      }
      dragFinalizedRef.current = true;
      const origin = originForPoint(
        activeDrag.shapeId,
        point,
        activeDrag.visualLift,
        lastDragOriginRef.current,
      );
      // The pre-clear state ends with the gesture. Any following clear visuals
      // belong to the committed effect system, including while a rejected
      // piece animates back to its tray.
      lastDragOriginRef.current = null;
      setDragOrigin(null);
      const placed = origin ? controllerRef.current.place(activeDrag.intent, origin) : false;
      if (placed) {
        clearDrag(activeDrag.id);
      } else {
        // Dropped outside the board or onto an invalid cell: play the return
        // animation, which clears the drag on completion. A drop onto the board
        // that the domain rejected counts as a rejected placement attempt.
        dragRef.current = null;
        setReturning(true);
        onRejectedRef.current?.(origin !== null);
      }
    },
    [clearDrag, controllerRef, originForPoint],
  );

  const handleDragCancel = useCallback((handId: string) => {
    const activeDrag = dragRef.current;
    if (!activeDrag || activeDrag.handId !== handId || dragFinalizedRef.current) {
      return;
    }
    dragFinalizedRef.current = true;
    dragRef.current = null;
    lastDragOriginRef.current = null;
    setDragOrigin(null);
    setReturning(true);
  }, []);

  /** The board has just measured its cells: use the size before the next render. */
  const noteCellSize = useCallback((size: number) => {
    cellSizeRef.current = size;
  }, []);

  /** Whether a ghost is on screen, moving or gliding home. */
  const hasVisibleDrag = useCallback(() => visibleDragIdRef.current !== null, []);

  return {
    boardRef,
    ghostRef,
    noteCellSize,
    drag,
    dragOrigin,
    returning,
    /** True while a finger holds a piece. A piece gliding home does not count. */
    active: drag !== null && !returning,
    hasVisibleDrag,
    clearDrag,
    onDragStart: handleDragStart,
    onDragMove: handleDragMove,
    onDragEnd: handleDragEnd,
    onDragCancel: handleDragCancel,
  };
}

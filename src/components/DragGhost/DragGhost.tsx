import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { getShapeById } from "../../domain/shapes";
import { cellRadius, spacing } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";
import { blockColor } from "../../ui/themes";
import { blockSprite } from "../../ui/blockSprites";
import { blockSurface } from "../../ui/blockSurface";
import { BlockSurface } from "../BlockSurface";
import { FuseMark } from "../FuseMark";
import {
  DRAG_GHOST_INVALID_OPACITY,
  DRAG_GHOST_OPACITY,
  INVALID_RETURN_MS,
  PICKUP_SCALE,
  dragLiftForCell,
} from "../../ui/pieceInteraction";

const GUTTER = spacing.gridGutter;

export type DragGhostHandle = {
  /** Move the ghost so it floats above the given window-space finger point. */
  moveTo: (x: number, y: number) => void;
};

type DragGhostProps = {
  shapeId: string;
  colorId: string;
  cellSize: number;
  initialX: number;
  initialY: number;
  valid: boolean;
  /** Cell-derived vertical clearance. Defaults from `cellSize` for isolated uses. */
  visualLift?: number;
  /** When true, the ghost plays a brief return-to-tray animation and then
   *  calls onReturnComplete (an invalid/cancelled drop). */
  returning?: boolean;
  reducedMotion?: boolean;
  onReturnComplete?: () => void;
  /** Starting countdown, set only for a piece that carries a fuse. */
  fuseCountdown?: number;
};

/** A translucent copy of the dragged piece that follows the finger. Its
 *  position is a native-backed `Animated.ValueXY` driven imperatively through
 *  the ref, so a pointer move updates the value directly and NEVER triggers a
 *  React render — no per-frame setState, no board rerender. The board is only
 *  touched when the mapped origin cell actually changes (the screen's job). */
export const DragGhost = forwardRef<DragGhostHandle, DragGhostProps>(function DragGhost(
  {
    shapeId,
    colorId,
    cellSize,
    initialX,
    initialY,
    valid,
    visualLift = dragLiftForCell(cellSize),
    returning,
    reducedMotion,
    onReturnComplete,
    fuseCountdown,
  },
  ref,
) {
  const theme = useTheme();
  const [pos] = useState(() => new Animated.ValueXY({ x: initialX, y: initialY }));
  const [opacity] = useState(() => new Animated.Value(1));
  // Rest at the small lift scale while motion is allowed so the piece reads as
  // picked up the instant the drag begins; reduced motion rests at 1 (no lift).
  const [scale] = useState(() => new Animated.Value(reducedMotion ? 1 : PICKUP_SCALE));

  useImperativeHandle(
    ref,
    () => ({
      // Position is pushed straight into the native-backed value — no setState,
      // so following the finger costs zero React renders.
      moveTo: (x: number, y: number) => pos.setValue({ x, y }),
    }),
    [pos],
  );

  useEffect(() => {
    if (!returning) {
      return;
    }
    if (reducedMotion) {
      onReturnComplete?.();
      return;
    }
    // Invalid/cancelled drop: glide back to the pick-up point (its original tray
    // slot) while fading and shrinking, then clear. Short and deterministic.
    const animation = Animated.parallel([
      Animated.timing(pos, {
        toValue: { x: initialX, y: initialY },
        duration: INVALID_RETURN_MS,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: INVALID_RETURN_MS,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 0.85,
        duration: INVALID_RETURN_MS,
        useNativeDriver: true,
      }),
    ]);
    animation.start(({ finished }) => {
      if (finished) {
        onReturnComplete?.();
      }
    });
    return () => animation.stop();
  }, [returning, reducedMotion, pos, opacity, scale, initialX, initialY, onReturnComplete]);

  const shape = getShapeById(shapeId);
  if (!shape) {
    return null;
  }

  const accent = blockColor(theme, colorId);
  // The piece keeps its own picture. Over a bad landing it fades and gets a
  // dashed edge; red is kept for a fuse at 1.
  const block = {
    ...blockSurface(theme, accent, "tray"),
    opacity: valid ? DRAG_GHOST_OPACITY : DRAG_GHOST_INVALID_OPACITY,
  };
  const maxRow = Math.max(...shape.cells.map((cell) => cell.row));
  const maxColumn = Math.max(...shape.cells.map((cell) => cell.column));
  const pitch = cellSize + GUTTER;
  const width = (maxColumn + 1) * pitch - GUTTER;
  const height = (maxRow + 1) * pitch - GUTTER;

  // The anchor is a zero-size point translated to the finger; the piece is drawn
  // offset up-and-left from it (centered horizontally, floated above). Position
  // MUST be a transform so it can ride the native driver (top/left cannot), so a
  // translate is always present — but it is a real position, not an identity
  // transform. The scale (lift/return) is the only motion transform, and it is
  // omitted entirely under reduced motion. The ghost has no overflow:hidden and
  // no elevation, so it is clear of the Android rounded-layer black-render trap.
  const transform = reducedMotion
    ? pos.getTranslateTransform()
    : [...pos.getTranslateTransform(), { scale }];

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.anchor, { opacity, transform }]}
      testID="drag-ghost"
    >
      <Animated.View
        style={{
          position: "absolute",
          left: -width / 2,
          top: -(visualLift + height),
          width,
          height,
        }}
      >
        {shape.cells.map((cell, index) => (
          <Animated.View
            key={`${cell.row}-${cell.column}`}
            style={[
              styles.cell,
              {
                width: cellSize,
                height: cellSize,
                top: cell.row * pitch,
                left: cell.column * pitch,
              },
            ]}
            testID={`drag-ghost-cell-${cell.row}-${cell.column}`}
          >
            <View style={styles.block}>
              <BlockSurface size={cellSize} surface={block} sprite={blockSprite(colorId)} />
            </View>
            {valid ? null : (
              <View
                style={[
                  styles.badEdge,
                  { borderRadius: cellRadius(cellSize), borderColor: theme.onSurfaceVariant },
                ]}
                testID={`drag-ghost-bad-${cell.row}-${cell.column}`}
              />
            )}
            {index === 0 && fuseCountdown !== undefined ? (
              <FuseMark cellSize={cellSize} countdown={fuseCountdown} />
            ) : null}
          </Animated.View>
        ))}
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  anchor: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: 20,
  },
  cell: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  block: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  badEdge: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    borderStyle: "dashed",
  },
});

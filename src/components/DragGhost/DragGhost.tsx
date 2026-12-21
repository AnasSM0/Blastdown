import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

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
  LEAN_LIMIT,
  LIFT_SCALES,
  RETURN_GLIDE_MS,
  RETURN_SHAKE_AT_MS,
  RETURN_SHAKE_MS,
  dragLiftForCell,
  nextLean,
  returnShake,
  type Lean,
  type TrayHome,
} from "../../ui/pieceInteraction";
import { motionKey } from "../../ui/motionKey";
import { DRAG_GHOST_OVER_BOARD_OPACITY } from "../../config/drag";

const GUTTER = spacing.gridGutter;
const SHADOW = "#070b2e";
const SHADOW_OPACITY = 0.3;
const TRAY_SIZE = LIFT_SCALES[0][1];
const UPRIGHT: Lean = { speed: 0, lean: 0 };
const SHAKE_STEPS = Array.from({ length: 21 }, (_, index) => index / 20);

export type DragGhostHandle = {
  /** Move the ghost so it floats above the given window-space finger point.
   *  `fingerX` is what the piece leans by. Over the board it stands upright:
   *  the board shows the landing, and a tilted block is hard to aim. */
  moveTo: (x: number, y: number, fingerX?: number, overBoard?: boolean) => void;
};

type DragGhostProps = {
  shapeId: string;
  colorId: string;
  cellSize: number;
  initialX: number;
  initialY: number;
  valid: boolean;
  /** Held over the grid: it lets the landing under it show through. */
  overBoard?: boolean;
  /** Cell-derived vertical clearance. Defaults from `cellSize` for isolated uses. */
  visualLift?: number;
  /** When true, the ghost plays a brief return-to-tray animation and then
   *  calls onReturnComplete (an invalid/cancelled drop). */
  returning?: boolean;
  /** The slot it came from. Without one it returns to where it was picked up. */
  home?: TrayHome;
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
    overBoard = false,
    visualLift = dragLiftForCell(cellSize),
    returning,
    home,
    reducedMotion,
    onReturnComplete,
    fuseCountdown,
  },
  ref,
) {
  const theme = useTheme();
  const [pos] = useState(() => new Animated.ValueXY({ x: initialX, y: initialY }));
  // Starts at tray size while motion is allowed and grows into the hand; reduced
  // motion shows the full size at once.
  const [scale] = useState(() => new Animated.Value(reducedMotion ? 1 : TRAY_SIZE));
  const [lean] = useState(() => new Animated.Value(0));
  const [shake] = useState(() => new Animated.Value(0));
  const heldRef = useRef(UPRIGHT);
  const fingerRef = useRef(initialX);
  const frameRef = useRef<number | null>(null);

  // Runs only while the piece leans, and stops once it stands up again.
  const leanOn = useCallback(() => {
    if (frameRef.current !== null) {
      return;
    }
    const step = () => {
      const next = nextLean(heldRef.current);
      const still = Math.abs(next.lean) < 0.002 && Math.abs(next.speed) < 0.2;
      heldRef.current = still ? UPRIGHT : next;
      lean.setValue(heldRef.current.lean);
      frameRef.current = still ? null : requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);
  }, [lean]);
  useEffect(
    () => () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (reducedMotion) {
      return;
    }
    const animation = Animated.sequence(
      LIFT_SCALES.slice(1).map(([at, size], index) =>
        Animated.timing(scale, {
          toValue: size,
          duration: at - LIFT_SCALES[index][0],
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ),
    );
    animation.start();
    return () => animation.stop();
  }, [reducedMotion, scale]);

  useImperativeHandle(
    ref,
    () => ({
      // Position is pushed straight into the native-backed value — no setState,
      // so following the finger costs zero React renders.
      moveTo: (x: number, y: number, fingerX = x, overBoard = false) => {
        pos.setValue({ x, y });
        if (!reducedMotion) {
          const { speed, lean: leaning } = heldRef.current;
          // Over the board the lean only eases back to upright. The rotate stays
          // in the style (Fabric): standing up is the value going to 0.
          heldRef.current = overBoard
            ? { speed: 0, lean: leaning }
            : { speed: speed + fingerX - fingerRef.current, lean: leaning };
          leanOn();
        }
        fingerRef.current = fingerX;
      },
    }),
    [leanOn, pos, reducedMotion],
  );

  const shape = getShapeById(shapeId);
  const maxRow = Math.max(0, ...(shape?.cells ?? []).map((cell) => cell.row));
  const maxColumn = Math.max(0, ...(shape?.cells ?? []).map((cell) => cell.column));
  const pitch = cellSize + GUTTER;
  const width = (maxColumn + 1) * pitch - GUTTER;
  const height = (maxRow + 1) * pitch - GUTTER;

  const homeX = home?.x ?? initialX;
  const homeY = home?.y ?? initialY;
  const homeScale = home ? home.cellSize / cellSize : TRAY_SIZE;

  useEffect(() => {
    if (!returning) {
      return;
    }
    if (reducedMotion) {
      onReturnComplete?.();
      return;
    }
    // Invalid/cancelled drop: glide back to the slot it came from, shrink to tray
    // size and shake there, then clear. The piece hangs above its anchor, so the
    // anchor ends below the slot by as much.
    const hang = (visualLift + height / 2) * homeScale;
    // The finger is gone, so the piece stands up on the way.
    heldRef.current = { speed: 0, lean: heldRef.current.lean };
    const glide = {
      duration: RETURN_GLIDE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    };
    const animation = Animated.parallel([
      Animated.timing(pos, { ...glide, toValue: { x: homeX, y: homeY + hang } }),
      Animated.timing(scale, { ...glide, toValue: homeScale }),
      Animated.timing(shake, {
        toValue: 1,
        delay: RETURN_SHAKE_AT_MS,
        duration: RETURN_SHAKE_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ]);
    animation.start(({ finished }) => {
      if (finished) {
        onReturnComplete?.();
      }
    });
    return () => animation.stop();
  }, [
    returning,
    reducedMotion,
    pos,
    scale,
    shake,
    homeX,
    homeY,
    homeScale,
    visualLift,
    height,
    onReturnComplete,
  ]);

  if (!shape) {
    return null;
  }

  const accent = blockColor(theme, colorId);
  // The piece keeps its own picture. Over the grid the landing shows through
  // it; over a bad landing it fades further and gets a dashed edge; red is kept
  // for a fuse at 1.
  const block = {
    ...blockSurface(theme, accent, "tray"),
    opacity: !valid
      ? DRAG_GHOST_INVALID_OPACITY
      : overBoard
        ? DRAG_GHOST_OVER_BOARD_OPACITY
        : DRAG_GHOST_OPACITY,
  };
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
  const ownMotion = reducedMotion
    ? null
    : {
        transform: [
          {
            translateX: shake.interpolate({
              inputRange: SHAKE_STEPS,
              // The anchor shrinks everything in it, the shake included.
              outputRange: SHAKE_STEPS.map((at) => returnShake(at) / homeScale),
            }),
          },
          {
            rotate: lean.interpolate({
              inputRange: [-LEAN_LIMIT, LEAN_LIMIT],
              outputRange: [`${-LEAN_LIMIT}rad`, `${LEAN_LIMIT}rad`],
            }),
          },
        ],
      };

  return (
    <Animated.View pointerEvents="none" style={[styles.anchor, { transform }]} testID="drag-ghost">
      <View
        style={{
          position: "absolute",
          left: -width / 2,
          top: -(visualLift + height),
          width,
          height,
        }}
      >
        {/* Over the grid the landing shows where the block goes; a dark drop
            shadow there would read as a second, wrong landing. */}
        {overBoard ? null : (
          <View style={styles.shadow} testID="drag-ghost-shadow">
            {shape.cells.map((cell) => (
              <View
                key={`${cell.row}-${cell.column}`}
                style={[
                  styles.cell,
                  {
                    width: cellSize,
                    height: cellSize,
                    top: cell.row * pitch,
                    left: cell.column * pitch,
                    borderRadius: cellRadius(cellSize),
                    backgroundColor: SHADOW,
                  },
                ]}
              />
            ))}
          </View>
        )}
        <Animated.View
          key={motionKey(reducedMotion)}
          style={[styles.piece, ownMotion]}
          testID="drag-ghost-piece"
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
                <BlockSurface
                  size={cellSize}
                  surface={block}
                  sprite={blockSprite(colorId)}
                  testID={`drag-ghost-block-${cell.row}-${cell.column}`}
                />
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
      </View>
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
  shadow: {
    position: "absolute",
    top: 10,
    left: 4,
    opacity: SHADOW_OPACITY,
  },
  piece: {
    width: "100%",
    height: "100%",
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

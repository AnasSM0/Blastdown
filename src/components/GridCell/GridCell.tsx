import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";

import type { GridCell as DomainGridCell } from "../../domain/gameTypes";
import type { CellPosition } from "../../domain/placement";
import { cellRadius, spacing } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";
import { blockColor } from "../../ui/themes";
import { blockSprite } from "../../ui/blockSprites";
import { blockSurface, type BlockVariant } from "../../ui/blockSurface";
import { BlockSurface } from "../BlockSurface";
import { RubbleSurface } from "../RubbleSurface";
import { motionKey } from "../../ui/motionKey";
import { PLACEMENT_START_SCALE } from "../../ui/pieceInteraction";
// Shared with the cinematic renderer's accessibility overlay, so a board cell
// says the same thing whichever renderer drew it.
import { cellLabel, placementHintFor } from "./cellLabel";
import {
  CONTOUR_BOTTOM,
  CONTOUR_INNER_BOTTOM_LEFT,
  CONTOUR_INNER_BOTTOM_RIGHT,
  CONTOUR_INNER_TOP_LEFT,
  CONTOUR_INNER_TOP_RIGHT,
  CONTOUR_LEFT,
  CONTOUR_RIGHT,
  CONTOUR_TOP,
} from "./contour";

const INNER_CORNERS = [
  { bit: CONTOUR_INNER_TOP_LEFT, name: "top-left", at: { top: 0, left: 0 } },
  { bit: CONTOUR_INNER_TOP_RIGHT, name: "top-right", at: { top: 0, right: 0 } },
  { bit: CONTOUR_INNER_BOTTOM_RIGHT, name: "bottom-right", at: { bottom: 0, right: 0 } },
  { bit: CONTOUR_INNER_BOTTOM_LEFT, name: "bottom-left", at: { bottom: 0, left: 0 } },
] as const;

export type CellPreviewState = "valid" | "invalid" | "conflict";

/** The rim round a fuse piece, so its cells read as one group. It is heavier at
 *  1, so the last turn never depends on colour alone. */
const CONTOUR_WIDTH = 2;
const CRITICAL_CONTOUR_WIDTH = 3;

type GridCellProps = {
  cell: DomainGridCell;
  row: number;
  column: number;
  size: number;
  previewState?: CellPreviewState;
  /** Colour of the piece being previewed; a good landing is tinted with it. */
  previewColorId?: string;
  /** Solid accent ring marking a rewarded-defuse target piece (Stitch 07). */
  highlighted?: boolean;
  /** True when this cell belongs to a timed piece whose countdown is urgent —
   *  turns the rim red and heavier. The block keeps its own picture. Derived
   *  from existing badge metadata by the board, not here. */
  critical?: boolean;
  /** Boundary sides of this cell within its timed piece, packed as a bitmask
   *  (see `contourMaskOf`). Present only for timed cells; drives the shared
   *  piece contour. A number rather than an object so the cell stays memoizable. */
  contourMask?: number;
  /** Called with this cell's own position. Taking the position (instead of a
   *  bound closure) lets the board pass one stable handler to all 64 cells, so
   *  a re-render of the board doesn't hand every cell a new prop. */
  onPress?: (position: CellPosition) => void;
  onPreviewChange?: (position: CellPosition | null) => void;
  /** Changes each turn a piece lands on this cell, triggering a brief settle
   *  "snap" (docs/ANIMATION_SPEC.md "Placement feedback"). Undefined = no
   *  recent placement here. */
  flashNonce?: number | string;
  /** Deterministic row-major settle schedule from the shared board contract. */
  settleDelayMs?: number;
  settleDurationMs?: number;
  reducedMotion?: boolean;
  /** Anchor validity of the currently selected piece at this empty cell, from
   *  the domain's own placement preview. Present only on empty cells while a
   *  piece is selected; undefined otherwise (no selection, or a non-empty cell).
   *  Drives the placement hint so it mirrors the engine, never over-promises. */
  placementState?: "valid" | "invalid";
  /** Remaining move count of this cell's timed piece, announced in the label so
   *  the countdown never relies on color/glow alone. Timed cells only. */
  remainingTurns?: number;
  /** True on the one cell of a timed piece that shows the countdown; clearing
   *  it defuses the piece, so the label names it. */
  numbered?: boolean;
  /** True while the run's freeze is active — announced on timed cells so the
   *  paused state is conveyed without color. */
  frozen?: boolean;
};

/** Maps a cell preview state to its shared block-surface variant. */
const PREVIEW_VARIANT: Record<CellPreviewState, BlockVariant> = {
  valid: "previewValid",
  invalid: "previewInvalid",
  conflict: "previewConflict",
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Presentation of one board cell. All colors come from the active theme. */
function GridCellImpl({
  cell,
  row,
  column,
  size,
  previewState,
  previewColorId,
  highlighted,
  critical,
  contourMask,
  onPress,
  onPreviewChange,
  flashNonce,
  settleDelayMs = 0,
  settleDurationMs = 0,
  reducedMotion,
  placementState,
  remainingTurns,
  numbered,
  frozen,
}: GridCellProps) {
  const theme = useTheme();
  const corner = { borderRadius: cellRadius(size) };
  const base = { width: size, height: size, ...corner };
  const [snap] = useState(() => new Animated.Value(1));
  const lastFlash = useRef<number | string | undefined>(undefined);
  const handlePress = useCallback(() => onPress?.({ row, column }), [onPress, row, column]);
  const handlePressIn = useCallback(
    () => onPreviewChange?.({ row, column }),
    [onPreviewChange, row, column],
  );
  const handlePressOut = useCallback(() => onPreviewChange?.(null), [onPreviewChange]);

  useEffect(() => {
    if (flashNonce === undefined || flashNonce === lastFlash.current) {
      return;
    }
    lastFlash.current = flashNonce;
    if (reducedMotion) {
      return;
    }
    snap.setValue(PLACEMENT_START_SCALE);
    const animation = Animated.sequence([
      Animated.delay(settleDelayMs),
      Animated.timing(snap, {
        toValue: 1,
        duration: settleDurationMs,
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => {
      animation.stop();
      snap.setValue(1);
    };
  }, [flashNonce, reducedMotion, settleDelayMs, settleDurationMs, snap]);

  // Filled blocks and rubble draw a picture; an empty cell is a flat fill on the
  // pressable itself.
  const isBlock = cell.kind === "timed" || cell.kind === "normal";
  const blockAccent = isBlock ? blockColor(theme, cell.colorId) : null;
  const blockVariant: BlockVariant = critical ? "critical" : "normal";

  let visual;
  switch (cell.kind) {
    case "empty":
      // A subdued fill distinct from the board panel so the 8×8 grid reads
      // clearly, without competing with filled blocks, previews, or rubble.
      visual = {
        backgroundColor: theme.emptyCell,
        borderWidth: 1,
        borderColor: theme.emptyCellBorder,
        // A darker top edge, so the cell reads as sunk into the board.
        borderTopColor: theme.emptyCellEdge,
      };
      break;
    case "rubble":
    case "timed":
    case "normal":
      // Transparent pressable; a child surface (BlockSurface / RubbleSurface)
      // paints the tile.
      visual = undefined;
      break;
  }

  // The scale transform promotes the cell to an Android hardware layer, which —
  // combined with a rounded, clipped child — triggers the Android "black box"
  // rendering bug (placed blocks turned black on-device). Under reduced motion
  // no flash animation runs, so the transform is omitted entirely; otherwise it
  // is only briefly non-identity during the placement snap.
  const cellTransform = reducedMotion ? undefined : { transform: [{ scale: snap }] };

  const rimWidth = critical ? CRITICAL_CONTOUR_WIDTH : CONTOUR_WIDTH;
  const rimColor = critical ? theme.timerCritical : theme.timerNormal;
  // Round only where two outer sides meet.
  const cornerOf = (a: number, b: number) =>
    contourMask !== undefined && contourMask & a && contourMask & b ? corner.borderRadius : 0;

  const placementHint = placementHintFor(cell, onPress !== undefined, placementState);

  return (
    <AnimatedPressable
      key={motionKey(reducedMotion)}
      style={[styles.cell, base, visual, cellTransform]}
      onPress={onPress ? handlePress : undefined}
      onPressIn={onPreviewChange ? handlePressIn : undefined}
      onPressOut={onPreviewChange ? handlePressOut : undefined}
      disabled={onPress === undefined}
      testID={`cell-${row}-${column}`}
      accessibilityLabel={cellLabel(cell, row, column, {
        remainingTurns,
        critical,
        frozen,
        numbered,
      })}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityHint={placementHint}
      accessible
    >
      {isBlock && blockAccent ? (
        <BlockSurface
          size={size}
          surface={blockSurface(theme, blockAccent, blockVariant)}
          sprite={blockSprite(cell.colorId)}
          testID={`block-${row}-${column}`}
        />
      ) : null}
      {contourMask !== undefined ? (
        // A rim on the sides that face outside the fuse piece. Where the piece
        // goes on, the rim reaches across the gap, so it has no breaks. Never interactive and see-through inside; previews, the
        // highlight ring and the badge draw over it.
        <View
          pointerEvents="none"
          style={[
            styles.contour,
            {
              top: contourMask & CONTOUR_TOP ? 0 : -spacing.gridGutter,
              left: contourMask & CONTOUR_LEFT ? 0 : -spacing.gridGutter,
              right: contourMask & CONTOUR_RIGHT ? 0 : -spacing.gridGutter,
              bottom: contourMask & CONTOUR_BOTTOM ? 0 : -spacing.gridGutter,
              borderTopWidth: contourMask & CONTOUR_TOP ? rimWidth : 0,
              borderRightWidth: contourMask & CONTOUR_RIGHT ? rimWidth : 0,
              borderBottomWidth: contourMask & CONTOUR_BOTTOM ? rimWidth : 0,
              borderLeftWidth: contourMask & CONTOUR_LEFT ? rimWidth : 0,
              borderTopLeftRadius: cornerOf(CONTOUR_TOP, CONTOUR_LEFT),
              borderTopRightRadius: cornerOf(CONTOUR_TOP, CONTOUR_RIGHT),
              borderBottomLeftRadius: cornerOf(CONTOUR_BOTTOM, CONTOUR_LEFT),
              borderBottomRightRadius: cornerOf(CONTOUR_BOTTOM, CONTOUR_RIGHT),
              borderColor: rimColor,
            },
          ]}
          testID={`contour-${row}-${column}`}
        />
      ) : null}
      {contourMask !== undefined
        ? // Where an L or T turns inward, the two arms' rims only touch at a
          // point. This square joins them.
          INNER_CORNERS.filter(({ bit }) => contourMask & bit).map(({ name, at }) => (
            <View
              key={name}
              pointerEvents="none"
              style={[
                styles.innerCorner,
                at,
                { width: rimWidth, height: rimWidth, backgroundColor: rimColor },
              ]}
              testID={`contour-corner-${name}-${row}-${column}`}
            />
          ))
        : null}
      {cell.kind === "rubble" ? (
        <RubbleSurface size={size} testID={`rubble-${row}-${column}`} />
      ) : null}
      {previewState
        ? (() => {
            // A good landing is solid, in the piece's colour. A bad one is dashed
            // and colourless: red is kept for a fuse at 1.
            const goodAccent = previewColorId ? blockColor(theme, previewColorId) : theme.accent;
            const previewAccent = previewState === "valid" ? goodAccent : theme.onSurfaceVariant;
            const surface = blockSurface(theme, previewAccent, PREVIEW_VARIANT[previewState]);
            return (
              <View
                pointerEvents="none"
                style={[
                  styles.preview,
                  corner,
                  {
                    borderColor: surface.edge,
                    backgroundColor: surface.fill,
                    borderStyle: surface.dashed ? "dashed" : "solid",
                  },
                ]}
                testID={`preview-${previewState}-${row}-${column}`}
              />
            );
          })()
        : null}
      {highlighted ? (
        <View
          pointerEvents="none"
          style={[
            styles.highlight,
            corner,
            { borderColor: theme.accent, backgroundColor: `${theme.accent}33` },
          ]}
          testID={`highlight-${row}-${column}`}
        />
      ) : null}
    </AnimatedPressable>
  );
}

/** Memoized: every prop is a primitive or a stable reference (the domain reuses
 *  unchanged cell objects between turns, the board passes one shared press
 *  handler, and the contour is a bitmask), so a board re-render caused by an
 *  unrelated change re-renders only the cells that actually changed. */
export const GridCell = memo(GridCellImpl);

const styles = StyleSheet.create({
  cell: {
    // No `overflow: hidden`: a rounded, clipped view on an Android hardware
    // layer (from the cell transform) renders its background black. The child
    // surfaces already match the cell size, so nothing needs clipping here.
  },
  innerCorner: {
    position: "absolute",
  },
  contour: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  preview: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2,
  },
  highlight: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2,
  },
});

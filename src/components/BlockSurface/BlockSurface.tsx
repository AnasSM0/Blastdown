import { StyleSheet, View, type ImageSourcePropType } from "react-native";

import { cellRadius, radius } from "../../ui/theme";
import type { BlockSurfaceStyle } from "../../ui/blockSurface";
import { BlockPicture } from "./BlockPicture";

type BlockSurfaceProps = {
  /** Square edge length in px. */
  size: number;
  /** The flattened surface description for the block's current state. */
  surface: BlockSurfaceStyle;
  /** The block's picture. Drawn over the block's solid colour, in place of the
   *  border and highlight the plain block uses. */
  sprite?: ImageSourcePropType | null;
  /** Optional overlay content (e.g. a preview/highlight ring drawn on top). */
  children?: React.ReactNode;
  testID?: string;
};

/** One block. With a `sprite` it is that picture over a solid colour. Without one
 *  it is an opaque themed body, a saturated edge and a brighter upper highlight,
 *  drawn in code. Shared across the board so every filled block reads
 *  as the same material.
 *
 *  The block body deliberately carries NO Android `elevation`/shadow: an
 *  elevated child inside the cell's animated `transform` parent fails to render
 *  on Android (placed blocks vanished on-device), and a per-cell shadow across
 *  64 cells is the "expensive shadow" the spec forbids. Depth now comes from the
 *  opaque body + edge + sheen only. (`surface.glow` is still used elsewhere for
 *  the single selected tray slot, which is not nested under a transform.) */
export function BlockSurface({ size, surface, sprite, children, testID }: BlockSurfaceProps) {
  if (sprite) {
    return (
      <View
        testID={testID}
        style={{
          width: size,
          height: size,
          borderRadius: cellRadius(size),
          backgroundColor: surface.edge,
          opacity: surface.opacity,
        }}
      >
        <BlockPicture source={sprite} testID={testID ? `${testID}-picture` : undefined} />
        {children}
      </View>
    );
  }
  return (
    <View
      testID={testID}
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          backgroundColor: surface.fill,
          borderColor: surface.edge,
          borderWidth: surface.borderWidth,
          borderStyle: surface.dashed ? "dashed" : "solid",
          opacity: surface.opacity,
        },
      ]}
    >
      {surface.highlight ? (
        <View pointerEvents="none" style={[styles.sheen, { backgroundColor: surface.highlight }]} />
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // No `overflow: hidden`: a rounded, clipped View on an Android hardware layer
  // (the parent cell's transform) renders its background black instead of the
  // fill — the placed-block "turns black" bug. The sheen self-clips via its own
  // rounded top corners instead of relying on the tile clipping it.
  tile: {
    borderRadius: radius.cell,
  },
  // Upper-inner highlight: a soft sheen across the top of the tile that fades
  // by sitting at low opacity, giving the block a lit, slightly inset feel.
  sheen: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "45%",
    opacity: 0.22,
    borderTopLeftRadius: radius.cell,
    borderTopRightRadius: radius.cell,
  },
});

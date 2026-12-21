import { render } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";

import { GridCell, contourMaskOf } from "../../src/components/GridCell";
import type { GridCell as DomainGridCell } from "../../src/domain/gameTypes";
import { spacing } from "../../src/ui/theme";
import { blockColor, resolveTheme } from "../../src/ui/themes";
import { blockSprite, RUBBLE_SPRITE } from "../../src/ui/blockSprites";
import { PIECE_COLOR_IDS } from "../../src/config/balance";

const reactor = resolveTheme(undefined);

function fillOf(node: { props: Record<string, unknown> }): unknown {
  return StyleSheet.flatten(node.props.style as ViewStyle)?.backgroundColor;
}

function styleOf(node: { props: Record<string, unknown> }): ViewStyle {
  return (StyleSheet.flatten(node.props.style as ViewStyle) ?? {}) as ViewStyle;
}

async function renderCell(cell: DomainGridCell, extra?: Record<string, unknown>) {
  const result = await render(
    <GridCell cell={cell} row={0} column={0} size={40} onPress={() => {}} {...extra} />,
  );
  return result.getByTestId("cell-0-0");
}

describe("GridCell empty presentation (P1-3)", () => {
  it("fills an empty cell with the dedicated empty-cell token, not the board panel", async () => {
    const node = await renderCell({ kind: "empty" });
    expect(fillOf(node)).toBe(reactor.emptyCell);
    expect(fillOf(node)).not.toBe(reactor.boardBg);
  });

  it("renders a preview overlay distinct from the empty cell underneath", async () => {
    const result = await render(
      <GridCell cell={{ kind: "empty" }} row={0} column={0} size={40} previewState="valid" />,
    );
    expect(result.getByTestId("preview-valid-0-0")).toBeTruthy();
    expect(fillOf(result.getByTestId("cell-0-0"))).toBe(reactor.emptyCell);
  });

  it("tints a landing cell in the piece's own colour", async () => {
    const result = await render(
      <GridCell
        cell={{ kind: "empty" }}
        row={0}
        column={0}
        size={40}
        previewState="valid"
        previewColorId="green"
      />,
    );
    const preview = styleOf(result.getByTestId("preview-valid-0-0"));
    expect(preview.borderColor).toBe(blockColor(reactor, "green"));
    expect(preview.borderStyle).toBe("solid");
  });

  it("shows a bad landing with a dashed edge and without red", async () => {
    for (const previewState of ["invalid", "conflict"] as const) {
      const result = await render(
        <GridCell
          cell={{ kind: "empty" }}
          row={0}
          column={0}
          size={40}
          previewState={previewState}
          previewColorId="green"
        />,
      );
      const preview = styleOf(result.getByTestId(`preview-${previewState}-0-0`));
      expect(preview.borderStyle).toBe("dashed");
      expect(preview.borderColor).toBe(reactor.onSurfaceVariant);
    }
  });

  it("preserves the empty-cell accessibility label", async () => {
    const result = await render(<GridCell cell={{ kind: "empty" }} row={2} column={3} size={40} />);
    expect(result.getByLabelText(/empty cell.*row 3.*column 4/i)).toBeTruthy();
  });
});

describe("GridCell premium block surfaces (P1-4)", () => {
  it("renders the shared block material for every block color", async () => {
    for (const colorId of PIECE_COLOR_IDS) {
      const result = await render(
        <GridCell cell={{ kind: "normal", colorId }} row={0} column={0} size={40} />,
      );
      const tile = result.getByTestId("block-0-0");
      // The solid colour underneath shows until the picture has loaded.
      expect(fillOf(tile)).toBe(blockColor(reactor, colorId));
      const picture = result.getByTestId("block-0-0-picture");
      expect(picture.props.source).toEqual(blockSprite(colorId));
      expect(picture.props.fadeDuration).toBe(0);
    }
  });

  it("keeps empty, filled, and rubble surfaces visually distinct", async () => {
    const empty = fillOf(await renderCell({ kind: "empty" }));
    const rubbleResult = await render(
      <GridCell cell={{ kind: "rubble", explosionId: "e1" }} row={0} column={0} size={40} />,
    );
    const rubble = fillOf(rubbleResult.getByTestId("rubble-0-0"));
    const filledResult = await render(
      <GridCell cell={{ kind: "normal", colorId: "cyan" }} row={0} column={0} size={40} />,
    );
    const filled = fillOf(filledResult.getByTestId("block-0-0"));
    // Rubble uses its own graphite base, distinct from the empty cell and blocks.
    expect(rubble).toBe(reactor.rubbleFill);
    expect(rubbleResult.getByTestId("rubble-0-0-picture").props.source).toEqual(RUBBLE_SPRITE);
    expect(rubbleResult.getByTestId("rubble-0-0-picture").props.fadeDuration).toBe(0);
    expect(empty).not.toBe(filled);
    expect(empty).not.toBe(rubble);
    expect(filled).not.toBe(rubble);
  });

  it("renders rubble as a non-interactive tile", async () => {
    const result = await render(
      <GridCell cell={{ kind: "rubble", explosionId: "e1" }} row={2} column={3} size={40} />,
    );
    const tile = result.getByTestId("rubble-2-3");
    expect(tile).toBeTruthy();
    // The rubble surface never intercepts touches; the pressable behind it does.
    expect(tile.props.pointerEvents).toBe("none");
    // It is not a block tile and keeps its blocked/rubble label.
    expect(result.queryByTestId("block-2-3")).toBeNull();
    expect(result.getByLabelText(/rubble.*row 3.*column 4/i)).toBeTruthy();
  });

  it("marks a fuse at 1 with a heavier red rim and keeps the block's own picture", async () => {
    const cell = { kind: "timed", colorId: "cyan", pieceInstanceId: "p1" } as const;
    const contourMask = contourMaskOf({ top: true, right: true, bottom: true, left: true });
    const shared = { cell, row: 0, column: 0, size: 40, contourMask };
    const calm = await render(<GridCell {...shared} />);
    const urgent = await render(<GridCell {...shared} critical />);
    const calmRim = styleOf(calm.getByTestId("contour-0-0"));
    const urgentRim = styleOf(urgent.getByTestId("contour-0-0"));
    expect(calmRim.borderColor).toBe(reactor.timerNormal);
    expect(urgentRim.borderColor).toBe(reactor.timerCritical);
    // Weight, not colour alone.
    expect(Number(urgentRim.borderTopWidth)).toBeGreaterThan(Number(calmRim.borderTopWidth));
    expect(urgent.getByTestId("block-0-0-picture").props.source).toEqual(blockSprite("cyan"));
  });

  it("renders every placed color with a solid body distinct from the empty cell (regression)", async () => {
    // Guards the placed-block visibility regression: a normal placed block must
    // use the visible normal material, never a translucent/disabled/preview fill.
    for (const colorId of PIECE_COLOR_IDS) {
      const result = await render(
        <GridCell cell={{ kind: "normal", colorId }} row={0} column={0} size={40} />,
      );
      const fill = fillOf(result.getByTestId("block-0-0"));
      expect(fill).toBe(blockColor(reactor, colorId));
      // Opaque body (7-char hex, no alpha) that is not the empty-cell surface.
      expect(String(fill)).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(fill).not.toBe(reactor.emptyCell);
    }
  });

  it("draws the rim on outer sides only and carries it across the gap inside a piece", async () => {
    const result = await render(
      <GridCell
        cell={{ kind: "timed", colorId: "cyan", pieceInstanceId: "p1" }}
        row={0}
        column={0}
        size={40}
        contourMask={contourMaskOf({ top: true, right: false, bottom: true, left: true })}
      />,
    );
    const contour = styleOf(result.getByTestId("contour-0-0"));
    expect(contour.borderTopWidth).toBeGreaterThan(0);
    expect(contour.borderLeftWidth).toBeGreaterThan(0);
    expect(contour.borderBottomWidth).toBeGreaterThan(0);
    expect(contour.borderRightWidth).toBe(0);
    // The joined side reaches the next cell, so the rim has no break.
    expect(contour.right).toBe(-spacing.gridGutter);
    expect(contour.bottom).toBe(0);
    expect(result.getByTestId("contour-0-0").props.pointerEvents).toBe("none");
  });

  it("renders no contour when none is supplied", async () => {
    const result = await render(
      <GridCell cell={{ kind: "normal", colorId: "cyan" }} row={0} column={0} size={40} />,
    );
    expect(result.queryByTestId("contour-0-0")).toBeNull();
  });

  it("renders the placed block body with no Android elevation/shadow (device regression)", async () => {
    // An elevated child inside the cell's animated transform parent fails to
    // render on Android; the body must stay a plain opaque layer.
    const result = await render(
      <GridCell cell={{ kind: "normal", colorId: "cyan" }} row={0} column={0} size={40} />,
    );
    const tile = styleOf(result.getByTestId("block-0-0"));
    expect(tile.elevation).toBeUndefined();
    expect(tile.shadowColor).toBeUndefined();
    expect(tile.shadowRadius).toBeUndefined();
    // No `overflow: hidden`: a rounded clipped view on an Android hardware layer
    // renders black — the placed-block "turns black" bug. It must not be set.
    expect(tile.overflow).not.toBe("hidden");
    // Body is fully opaque and uses the normal (not disabled/preview) material.
    expect(tile.opacity).toBe(1);
    expect(tile.backgroundColor).toBe(blockColor(reactor, "cyan"));
  });

  it("does not paint empty-cell chrome or clip an occupied cell (device regression)", async () => {
    // The occupied cell's pressable stays transparent so nothing renders above
    // the block body; the empty-cell fill must never appear on a placed cell,
    // and the cell must not clip (overflow:hidden → Android black box).
    const result = await render(
      <GridCell cell={{ kind: "normal", colorId: "cyan" }} row={0} column={0} size={40} />,
    );
    const cell = styleOf(result.getByTestId("cell-0-0"));
    expect(cell.backgroundColor).toBeUndefined();
    expect(cell.backgroundColor).not.toBe(reactor.emptyCell);
    expect(cell.overflow).not.toBe("hidden");
  });

  it("omits the cell transform under reduced motion (no needless hardware layer)", async () => {
    // Under reduced motion no flash runs, so no transform is applied — avoiding
    // the Android hardware layer that triggers the rounded-view black box.
    const result = await render(
      <GridCell
        cell={{ kind: "normal", colorId: "cyan" }}
        row={0}
        column={0}
        size={40}
        reducedMotion
      />,
    );
    expect(styleOf(result.getByTestId("cell-0-0")).transform).toBeUndefined();
  });

  it("keeps a timed piece's contour border-only with a transparent interior", async () => {
    const result = await render(
      <GridCell
        cell={{ kind: "timed", colorId: "cyan", pieceInstanceId: "p1" }}
        row={0}
        column={0}
        size={40}
        contourMask={contourMaskOf({ top: true, right: true, bottom: true, left: true })}
      />,
    );
    const contour = styleOf(result.getByTestId("contour-0-0"));
    // No fill — the block body shows through the contour's interior.
    expect(contour.backgroundColor).toBeUndefined();
  });

  it("keeps the placed block fully visible under reduced motion (device regression)", async () => {
    // Reduced motion must affect animation only, never static visibility.
    const result = await render(
      <GridCell
        cell={{ kind: "normal", colorId: "amber" }}
        row={0}
        column={0}
        size={40}
        reducedMotion
      />,
    );
    const tile = styleOf(result.getByTestId("block-0-0"));
    expect(tile.opacity).toBe(1);
    expect(tile.backgroundColor).toBe(blockColor(reactor, "amber"));
  });

  it("does not render a block tile for empty or rubble cells", async () => {
    const empty = await render(<GridCell cell={{ kind: "empty" }} row={0} column={0} size={40} />);
    expect(empty.queryByTestId("block-0-0")).toBeNull();
    const rubble = await render(
      <GridCell cell={{ kind: "rubble", explosionId: "e1" }} row={0} column={0} size={40} />,
    );
    expect(rubble.queryByTestId("block-0-0")).toBeNull();
  });
});

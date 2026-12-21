import { act, fireEvent, render, within } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { PieceTray } from "../../src/components/PieceTray";
import type { HandPiece } from "../../src/domain/gameTypes";
import { getShapeById } from "../../src/domain/shapes";
import { trayMetrics } from "../../src/ui/pieceInteraction";

const hand: HandPiece[] = [
  { handId: "h1", shapeId: "single", colorId: "cyan", live: true },
  { handId: "h2", shapeId: "line3h", colorId: "purple", live: true },
  { handId: "h3", shapeId: "square2x2", colorId: "amber", live: true },
];

// Domain-format handIds (`hand-<refill>-<slot>`); the trailing index is the
// authoritative slot the tray must keep the piece in as the hand shrinks.
const slotHand: HandPiece[] = [
  { handId: "hand-0-0", shapeId: "single", colorId: "cyan", live: true },
  { handId: "hand-0-1", shapeId: "line3h", colorId: "purple", live: true },
  { handId: "hand-0-2", shapeId: "square2x2", colorId: "amber", live: true },
];

function styleOf(node: { props: Record<string, unknown> }): ViewStyle {
  return (StyleSheet.flatten(node.props.style as ViewStyle) ?? {}) as ViewStyle;
}

describe("PieceTray", () => {
  it("sets the pieces on one raised shelf, apart from the board", async () => {
    const view = await render(<PieceTray hand={hand} selectedHandId={null} onSelect={jest.fn()} />);
    const shelf = StyleSheet.flatten(view.getByTestId("piece-shelf").props.style);
    expect(shelf.backgroundColor).toBeTruthy();
    // The raised lip that makes it read as a shelf.
    expect(Number(shelf.borderBottomWidth)).toBeGreaterThan(Number(shelf.borderWidth));
    // The pieces sit on the shelf, not each in its own tile.
    const slot = StyleSheet.flatten(view.getByTestId("tray-piece-h1").props.style);
    expect(slot.backgroundColor).toBe("transparent");
  });

  it("paints the shelf as a lighter blue slab with a dark lip (Bright dusk)", async () => {
    const view = await render(<PieceTray hand={hand} selectedHandId={null} onSelect={jest.fn()} />);
    const shelf = StyleSheet.flatten(view.getByTestId("piece-shelf").props.style) as ViewStyle & {
      experimental_backgroundImage?: string;
    };
    expect(shelf.experimental_backgroundImage).toBe("linear-gradient(180deg, #4C5EE0, #3A4AC2)");
    expect(shelf.backgroundColor).toBe("#3A4AC2");
    expect(shelf.borderColor).toBe("#7D8CFF");
    expect(shelf.borderBottomColor).toBe("#24318F");
  });

  it("renders exactly three pieces when the hand is full", async () => {
    const result = await render(
      <PieceTray hand={hand} selectedHandId={null} onSelect={jest.fn()} />,
    );
    expect(result.getAllByTestId(/^tray-piece-/)).toHaveLength(3);
  });

  it("always renders exactly three fixed slots, full or partial (P1-7)", async () => {
    const full = await render(
      <PieceTray hand={slotHand} selectedHandId={null} onSelect={jest.fn()} />,
    );
    expect(full.getAllByTestId(/^tray-slot-\d+$/)).toHaveLength(3);

    const partial = await render(
      <PieceTray hand={[slotHand[0]]} selectedHandId={null} onSelect={jest.fn()} />,
    );
    // Still three slots; one piece, two dim placeholders.
    expect(partial.getAllByTestId(/^tray-slot-\d+$/)).toHaveLength(3);
    expect(partial.getAllByTestId(/^tray-piece-/)).toHaveLength(1);
    expect(partial.getAllByTestId("tray-slot-empty")).toHaveLength(2);
  });

  it.each([
    [0, "hand-0-1", "hand-0-2"],
    [1, "hand-0-0", "hand-0-2"],
    [2, "hand-0-0", "hand-0-1"],
  ])(
    "leaves a placeholder in consumed slot %i without reflowing the others (P1-7)",
    async (consumedIndex, keepA, keepB) => {
      const remaining = slotHand.filter((piece) => piece.handId !== `hand-0-${consumedIndex}`);
      const result = await render(
        <PieceTray hand={remaining} selectedHandId={null} onSelect={jest.fn()} />,
      );

      // The consumed slot holds the empty placeholder, in place…
      const consumedSlot = result.getByTestId(`tray-slot-${consumedIndex}`);
      expect(within(consumedSlot).getByTestId("tray-slot-empty")).toBeTruthy();
      expect(within(consumedSlot).queryByTestId(/^tray-piece-/)).toBeNull();

      // …and the two survivors stay in their original slots (no compaction).
      expect(result.getByTestId(`tray-piece-${keepA}`)).toBeTruthy();
      expect(result.getByTestId(`tray-piece-${keepB}`)).toBeTruthy();
      expect(result.getAllByTestId("tray-slot-empty")).toHaveLength(1);
    },
  );

  it("makes a consumed placeholder non-interactive (no button, not selectable) (P1-7)", async () => {
    const result = await render(
      <PieceTray hand={[slotHand[0], slotHand[2]]} selectedHandId={null} onSelect={jest.fn()} />,
    );
    const empty = within(result.getByTestId("tray-slot-1")).getByTestId("tray-slot-empty");
    // No button role and no piece testID → cannot be selected or dragged.
    expect(empty.props.accessibilityRole).toBeUndefined();
    expect(within(result.getByTestId("tray-slot-1")).queryByTestId(/^tray-piece-/)).toBeNull();
  });

  it("restores three active pieces on refill (P1-7)", async () => {
    const refilled: HandPiece[] = [
      { handId: "hand-1-0", shapeId: "single", colorId: "amber", live: true },
      { handId: "hand-1-1", shapeId: "line3h", colorId: "cyan", live: true },
      { handId: "hand-1-2", shapeId: "square2x2", colorId: "purple", live: true },
    ];
    const result = await render(
      <PieceTray hand={refilled} selectedHandId={null} onSelect={jest.fn()} />,
    );
    expect(result.getAllByTestId(/^tray-piece-/)).toHaveLength(3);
    expect(result.queryAllByTestId("tray-slot-empty")).toHaveLength(0);
  });

  it("keeps the selected piece selected when another slot is consumed (P1-7)", async () => {
    // Slot 1 consumed; slot 2 (hand-0-2) stays selected — selection is by
    // authoritative handId, independent of slot rendering.
    const result = await render(
      <PieceTray
        hand={[slotHand[0], slotHand[2]]}
        selectedHandId="hand-0-2"
        onSelect={jest.fn()}
      />,
    );
    expect(result.getByTestId("tray-piece-hand-0-2").props.accessibilityState?.selected).toBe(true);
    expect(result.getByTestId("tray-piece-hand-0-0").props.accessibilityState?.selected).toBe(
      false,
    );
  });

  it("does not clip slots with overflow:hidden (Android black-box guard) (P1-7)", async () => {
    const result = await render(
      <PieceTray hand={[slotHand[0]]} selectedHandId={null} onSelect={jest.fn()} />,
    );
    // A rounded, clipped slot on a hardware layer renders black on Android.
    expect(styleOf(result.getByTestId("tray-piece-hand-0-0")).overflow).not.toBe("hidden");
    expect(styleOf(result.getAllByTestId("tray-slot-empty")[0]).overflow).not.toBe("hidden");
  });

  it("fires onSelect with the piece's handId when tapped", async () => {
    const onSelect = jest.fn();
    const result = await render(
      <PieceTray hand={hand} selectedHandId={null} onSelect={onSelect} />,
    );
    await fireEvent.press(result.getByTestId("tray-piece-h2"));
    expect(onSelect).toHaveBeenCalledWith("h2");
  });

  it("shows pickup state on touch-down before the tap completes", async () => {
    const result = await render(
      <PieceTray hand={hand} selectedHandId={null} onSelect={jest.fn()} reducedMotion={false} />,
    );
    const piece = result.getByTestId("tray-piece-h1");

    await fireEvent(piece, "pressIn");

    expect(piece.props.accessibilityState?.selected).toBe(true);
    expect(styleOf(piece).transform).toEqual(
      expect.arrayContaining([expect.objectContaining({ translateY: expect.anything() })]),
    );
  });

  it("sizes previews adaptively from board geometry without shrinking a single to an icon", async () => {
    const result = await render(
      <PieceTray
        hand={hand}
        selectedHandId={null}
        onSelect={jest.fn()}
        boardCellSize={40}
        availableWidth={320}
      />,
    );
    const single = styleOf(result.getByTestId("tray-mini-cell-h1-0-0"));
    expect(single.width).toBeGreaterThanOrEqual(26);
    expect(single.width).toBeLessThanOrEqual(32);
  });

  it("marks the selected piece for accessibility", async () => {
    const result = await render(<PieceTray hand={hand} selectedHandId="h1" onSelect={jest.fn()} />);
    const selected = result.getByTestId("tray-piece-h1");
    expect(selected.props.accessibilityState?.selected).toBe(true);
  });

  it("describes each piece's shape and color in its label", async () => {
    const result = await render(
      <PieceTray hand={hand} selectedHandId={null} onSelect={jest.fn()} />,
    );
    expect(result.getByLabelText(/purple.*line3h/i)).toBeTruthy();
  });

  it("keeps tap-to-select working when drag handlers are wired", async () => {
    const onSelect = jest.fn();
    const result = await render(
      <PieceTray
        hand={hand}
        selectedHandId={null}
        onSelect={onSelect}
        onDragStart={jest.fn()}
        onDragMove={jest.fn()}
        onDragEnd={jest.fn()}
        draggingHandId={null}
      />,
    );
    // Tap fallback (accessibility path) must survive alongside the gesture.
    await fireEvent.press(result.getByTestId("tray-piece-h2"));
    expect(onSelect).toHaveBeenCalledWith("h2");
    expect(result.getAllByTestId(/^tray-piece-/)).toHaveLength(3);
  });

  it("says where the middle of the slot is, wherever the finger came down", async () => {
    const onDragStart = jest.fn();
    await render(
      <PieceTray
        hand={hand}
        selectedHandId={null}
        onSelect={jest.fn()}
        onDragStart={onDragStart}
        onDragMove={jest.fn()}
        onDragEnd={jest.fn()}
        boardCellSize={40}
        availableWidth={320}
      />,
    );
    const metrics = trayMetrics(40, 320);
    await act(() =>
      fireGestureHandler(getByGestureTestId("tray-drag-h2"), [
        { x: 10, y: 60, absoluteX: 210, absoluteY: 560 },
      ]),
    );
    const [handId, point, home] = onDragStart.mock.calls[0];
    expect([handId, point]).toEqual(["h2", { x: 210, y: 560 }]);
    expect(home.x).toBeCloseTo(200 + metrics.slotSize / 2);
    expect(home.y).toBeCloseTo(500 + metrics.slotSize / 2);
    const cells = getShapeById(hand[1].shapeId)!.cells;
    expect(home.cellSize).toBeCloseTo(
      metrics.shapeCellSize({
        maxRow: Math.max(...cells.map((cell) => cell.row)),
        maxColumn: Math.max(...cells.map((cell) => cell.column)),
      }),
    );
  });

  it("dims the slot of the piece currently being dragged", async () => {
    const result = await render(
      <PieceTray
        hand={hand}
        selectedHandId={null}
        onSelect={jest.fn()}
        onDragStart={jest.fn()}
        onDragMove={jest.fn()}
        onDragEnd={jest.fn()}
        draggingHandId="h1"
      />,
    );
    expect(styleOf(result.getByTestId("tray-piece-h1")).opacity).toBe(0.4);
  });
});

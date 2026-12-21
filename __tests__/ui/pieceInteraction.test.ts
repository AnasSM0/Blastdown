import {
  DRAG_GHOST_INVALID_OPACITY,
  DRAG_GHOST_OPACITY,
  INVALID_PREVIEW_MS,
  RETURN_TOTAL_MS,
  PICKUP_LIFT_PX,
  PICKUP_MS,
  PICKUP_SCALE,
  PLACEMENT_SETTLE_MS,
  REFILL_POP_MS,
  REFILL_POP_SIZES,
  dragLiftForCell,
  placementSettlePlan,
  refillPlanForSlot,
  TRAY_MAX_SHELF_HEIGHT,
  trayMetrics,
} from "../../src/ui/pieceInteraction";
import {
  dragOriginFromFinger,
  fingerPointForDragOrigin,
  stableDragOriginFromFinger,
  type BoardLayout,
} from "../../src/ui/boardGeometry";

const layout: BoardLayout = {
  contentLeft: 20,
  contentTop: 40,
  cellSize: 36,
  pitch: 38,
  size: 8,
};

describe("piece interaction presentation contract", () => {
  it("uses the approved immediate pickup, ghost, rejection, and settle timing", () => {
    expect(PICKUP_LIFT_PX).toBe(4);
    expect(PICKUP_SCALE).toBe(1.06);
    expect(PICKUP_MS).toBe(120);
    expect(DRAG_GHOST_OPACITY).toBeCloseTo(0.85);
    expect(DRAG_GHOST_INVALID_OPACITY).toBeCloseTo(0.4);
    expect(INVALID_PREVIEW_MS).toBe(180);
    expect(RETURN_TOTAL_MS).toBeLessThanOrEqual(400);
    expect(PLACEMENT_SETTLE_MS).toBeGreaterThanOrEqual(180);
    expect(PLACEMENT_SETTLE_MS).toBeLessThanOrEqual(220);
    expect(REFILL_POP_MS).toBeGreaterThanOrEqual(200);
    expect(REFILL_POP_MS).toBeLessThanOrEqual(300);
  });

  it.each([
    [320, 34],
    [360, 39],
    [412, 45],
  ])("keeps three adaptive tray slots usable at %ipx", (availableWidth, boardCellSize) => {
    const metrics = trayMetrics(boardCellSize, availableWidth);
    // Three slots, their gaps and the shelf's own edges all fit the width.
    expect(metrics.slotSize * 3 + metrics.gap * 2 + metrics.shelfPadding * 2).toBeLessThanOrEqual(
      availableWidth,
    );
    expect(metrics.singleCellSize / boardCellSize).toBeGreaterThanOrEqual(0.65);
    expect(metrics.singleCellSize / boardCellSize).toBeLessThanOrEqual(0.8);
    expect(metrics.shapeCellSize({ maxRow: 2, maxColumn: 2 })).toBeLessThanOrEqual(
      metrics.singleCellSize,
    );
  });

  it.each([
    [320, 34],
    [360, 39],
    [412, 45],
  ])("draws tray pieces large enough to read at %ipx", (availableWidth, boardCellSize) => {
    const metrics = trayMetrics(boardCellSize, availableWidth);
    // The owner mistook board blocks for the pieces to play (2026-12-20): the
    // tray drew a three-long piece at about a third of board scale.
    expect(
      metrics.shapeCellSize({ maxRow: 0, maxColumn: 2 }) / boardCellSize,
    ).toBeGreaterThanOrEqual(0.58);
    expect(
      metrics.shapeCellSize({ maxRow: 1, maxColumn: 1 }) / boardCellSize,
    ).toBeGreaterThanOrEqual(0.65);
    // The longest piece still shows five separate blocks.
    expect(metrics.shapeCellSize({ maxRow: 0, maxColumn: 4 })).toBeGreaterThanOrEqual(12);
    // A piece never draws larger than on the board, whatever the slot allows.
    expect(metrics.shapeCellSize({ maxRow: 0, maxColumn: 0 })).toBeLessThan(boardCellSize);
  });

  it("gives the shelf room for its slots, its edges and its raised lip", () => {
    const metrics = trayMetrics(39, 360);
    expect(metrics.shelfHeight).toBeGreaterThan(metrics.slotSize);
    expect(metrics.shelfHeight).toBeLessThanOrEqual(TRAY_MAX_SHELF_HEIGHT);
    // A small board (short screen) gets a smaller shelf, so the board keeps its room.
    expect(trayMetrics(26, 360).shelfHeight).toBeLessThan(metrics.shelfHeight);
  });

  it("derives the visual drag lift from cell geometry and clamps extreme layouts", () => {
    expect(dragLiftForCell(20)).toBe(20);
    expect(dragLiftForCell(36)).toBeGreaterThan(20);
    expect(dragLiftForCell(80)).toBe(40);
  });

  it("orders a multi-cell settle deterministically while every cell finishes together", () => {
    const cells = [
      { row: 2, column: 4 },
      { row: 1, column: 5 },
      { row: 1, column: 4 },
    ];
    expect(placementSettlePlan(cells, false)).toEqual([
      { cell: { row: 1, column: 4 }, delayMs: 0, durationMs: PLACEMENT_SETTLE_MS },
      { cell: { row: 1, column: 5 }, delayMs: 18, durationMs: PLACEMENT_SETTLE_MS - 18 },
      { cell: { row: 2, column: 4 }, delayMs: 36, durationMs: PLACEMENT_SETTLE_MS - 36 },
    ]);
    expect(placementSettlePlan(cells, true).every((step) => step.delayMs === 0)).toBe(true);
  });

  it("pops new pieces in one after another and shows them at once under reduced motion", () => {
    expect([0, 1, 2].map((slot) => refillPlanForSlot(slot, false))).toEqual([
      { delayMs: 0, durationMs: REFILL_POP_MS },
      { delayMs: 55, durationMs: REFILL_POP_MS },
      { delayMs: 110, durationMs: REFILL_POP_MS },
    ]);
    expect(refillPlanForSlot(2, true)).toEqual({ delayMs: 0, durationMs: 0 });
    expect(REFILL_POP_SIZES.map(([, size]) => size)).toEqual([0, 1.16, 0.95, 1]);
  });
});

describe("drag coordinate continuity", () => {
  const bounds = { maxRow: 1, maxColumn: 2 };

  it("keeps visual lift separate from the logical anchor across cell sizes", () => {
    const origin = { row: 3, column: 2 };
    for (const cellSize of [28, 36, 48]) {
      const responsiveLayout = {
        ...layout,
        cellSize,
        pitch: cellSize + 2,
      };
      const lift = dragLiftForCell(cellSize);
      const point = fingerPointForDragOrigin(origin, bounds, lift, responsiveLayout);
      expect(dragOriginFromFinger(point, bounds, lift, responsiveLayout)).toEqual(origin);
    }
  });

  it("holds an anchor through boundary noise but moves after a deliberate crossing", () => {
    const single = { maxRow: 0, maxColumn: 0 };
    const lift = dragLiftForCell(layout.cellSize);
    const previous = { row: 2, column: 2 };
    const boundaryX = layout.contentLeft + 3 * layout.pitch;
    const y = fingerPointForDragOrigin(previous, single, lift, layout).y;

    expect(
      stableDragOriginFromFinger({ x: boundaryX + 1, y }, single, lift, layout, previous),
    ).toEqual(previous);
    expect(
      stableDragOriginFromFinger(
        { x: boundaryX + layout.pitch * 0.2, y },
        single,
        lift,
        layout,
        previous,
      ),
    ).toEqual({ row: 2, column: 3 });
  });
});

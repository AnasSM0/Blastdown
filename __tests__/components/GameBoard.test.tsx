import { render } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";

import { BOARD_CONTENT_INSET } from "../../src/ui/boardGeometry";
import { spacing } from "../../src/ui/theme";
import { GameBoard } from "../../src/components/GameBoard";
import { EffectsLayer } from "../../src/components/effects/EffectsLayer";
import { buildEffectPlan } from "../../src/ui/effects/eventEffects";
import type { GridCell } from "../../src/domain/gameTypes";
import type { TimerBadgePlacement } from "../../src/domain/selectors";
import { resolveTheme } from "../../src/ui/themes";

const reactor = resolveTheme(undefined);

function makeEmptyGrid(size: number): GridCell[][] {
  return Array.from({ length: size }, () =>
    Array.from({ length: size }, (): GridCell => ({ kind: "empty" })),
  );
}

describe("GameBoard", () => {
  it("renders exactly 64 cells", async () => {
    const result = await render(<GameBoard grid={makeEmptyGrid(8)} badges={[]} boardSize={328} />);
    expect(result.getAllByTestId(/^cell-\d+-\d+$/)).toHaveLength(64);
  });

  it("stays square inside one plain frame", async () => {
    const result = await render(<GameBoard grid={makeEmptyGrid(8)} badges={[]} boardSize={328} />);
    // Board is square (1:1) at every width.
    const board = StyleSheet.flatten(result.getByTestId("game-board").props.style);
    expect(board.aspectRatio).toBe(1);
    expect(result.queryByTestId("board-frame-inner")).toBeNull();
    expect(result.queryByTestId("board-frame-corners")).toBeNull();
    expect(result.getAllByTestId(/^cell-\d+-\d+$/)).toHaveLength(64);
  });

  it("renders timed, normal, and rubble cells distinctly via accessibility labels", async () => {
    const grid = makeEmptyGrid(8);
    grid[1][1] = { kind: "timed", pieceInstanceId: "p1", colorId: "cyan" };
    grid[2][2] = { kind: "normal", colorId: "amber" };
    grid[3][3] = { kind: "rubble", explosionId: "e1" };

    const result = await render(<GameBoard grid={grid} badges={[]} boardSize={328} />);

    expect(result.getByLabelText(/cyan block.*row 2.*column 2/i)).toBeTruthy();
    expect(result.getByLabelText(/amber block.*row 3.*column 3/i)).toBeTruthy();
    expect(result.getByLabelText(/rubble.*row 4.*column 4/i)).toBeTruthy();
  });

  it("centres the fuse number on the cell that has to be cleared", async () => {
    const grid = makeEmptyGrid(8);
    grid[2][3] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
    const result = await render(
      <GameBoard
        grid={grid}
        boardSize={328}
        badges={[
          { pieceId: "a", position: { row: 2, column: 3 }, remainingTurns: 4, colorId: "cyan" },
        ]}
      />,
    );
    const cell = StyleSheet.flatten(result.getByTestId("cell-2-3").props.style);
    const anchor = StyleSheet.flatten(result.getByTestId("timer-badge-a").parent?.props.style);
    const pitch = Number(cell.width) + spacing.gridGutter;
    expect(anchor).toMatchObject({
      top: BOARD_CONTENT_INSET + 2 * pitch,
      left: BOARD_CONTENT_INSET + 3 * pitch,
      width: cell.width,
      height: cell.height,
      alignItems: "center",
      justifyContent: "center",
    });
  });

  it("renders exactly one timer badge per timed piece with its digit", async () => {
    const grid = makeEmptyGrid(8);
    // One 3-cell piece and one single-cell piece.
    grid[0][0] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
    grid[0][1] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
    grid[1][0] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
    grid[5][5] = { kind: "timed", pieceInstanceId: "b", colorId: "purple" };
    const badges: TimerBadgePlacement[] = [
      { pieceId: "a", position: { row: 0, column: 0 }, remainingTurns: 6, colorId: "cyan" },
      { pieceId: "b", position: { row: 5, column: 5 }, remainingTurns: 1, colorId: "purple" },
    ];

    const result = await render(<GameBoard grid={grid} badges={badges} boardSize={328} />);

    expect(result.getAllByTestId(/^timer-badge-/)).toHaveLength(2);
    expect(result.getByText("6")).toBeTruthy();
    expect(result.getByText("1")).toBeTruthy();
  });

  it("turns the rim red only round a piece at 1", async () => {
    const grid = makeEmptyGrid(8);
    grid[0][0] = { kind: "timed", pieceInstanceId: "urgent", colorId: "cyan" };
    grid[5][5] = { kind: "timed", pieceInstanceId: "calm", colorId: "cyan" };
    const badges: TimerBadgePlacement[] = [
      { pieceId: "urgent", position: { row: 0, column: 0 }, remainingTurns: 1, colorId: "cyan" },
      { pieceId: "calm", position: { row: 5, column: 5 }, remainingTurns: 6, colorId: "cyan" },
    ];

    const result = await render(<GameBoard grid={grid} badges={badges} boardSize={328} />);

    const rim = (testID: string) =>
      (StyleSheet.flatten(result.getByTestId(testID).props.style) as ViewStyle).borderColor;
    expect(rim("contour-0-0")).toBe(reactor.timerCritical);
    expect(rim("contour-5-5")).toBe(reactor.timerNormal);
  });

  it("draws a piece contour only on timed cells, following existing piece metadata (P1-5)", async () => {
    const grid = makeEmptyGrid(8);
    // A 2-cell horizontal timed piece and an unrelated normal block.
    grid[0][0] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
    grid[0][1] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
    grid[3][3] = { kind: "normal", colorId: "amber" };

    const result = await render(<GameBoard grid={grid} badges={[]} boardSize={328} />);

    // Both timed cells get a contour; the normal block and empty cells do not.
    expect(result.getByTestId("contour-0-0")).toBeTruthy();
    expect(result.getByTestId("contour-0-1")).toBeTruthy();
    expect(result.queryByTestId("contour-3-3")).toBeNull();
    expect(result.queryByTestId("contour-5-5")).toBeNull();

    // The shared side between the two cells is internal, so it is not stroked:
    // cell (0,0)'s right edge and cell (0,1)'s left edge carry no border width.
    const left = StyleSheet.flatten(result.getByTestId("contour-0-0").props.style) as ViewStyle;
    const right = StyleSheet.flatten(result.getByTestId("contour-0-1").props.style) as ViewStyle;
    expect(left.borderRightWidth).toBe(0);
    expect(left.borderLeftWidth).toBeGreaterThan(0);
    expect(right.borderLeftWidth).toBe(0);
    expect(right.borderRightWidth).toBeGreaterThan(0);
  });

  it("closes the rim where an L-shaped fuse piece turns inward", async () => {
    const grid = makeEmptyGrid(8);
    for (const [row, column] of [
      [0, 0],
      [1, 0],
      [1, 1],
    ]) {
      grid[row][column] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
    }
    const result = await render(<GameBoard grid={grid} badges={[]} boardSize={328} />);

    // The inside corner belongs to the cell the two arms share.
    const corner = StyleSheet.flatten(
      result.getByTestId("contour-corner-top-right-1-0").props.style,
    ) as ViewStyle;
    const arm = StyleSheet.flatten(result.getByTestId("contour-0-0").props.style) as ViewStyle;
    expect(corner).toMatchObject({ top: 0, right: 0, width: arm.borderRightWidth });
    expect(corner.backgroundColor).toBe(arm.borderColor);
    expect(result.queryAllByTestId(/^contour-corner-/)).toHaveLength(1);
    // Both arms reach that cell across the gap.
    const side = StyleSheet.flatten(result.getByTestId("contour-1-1").props.style) as ViewStyle;
    expect(arm.bottom).toBe(-spacing.gridGutter);
    expect(side.left).toBe(-spacing.gridGutter);
  });

  it("has no inside corners in a square fuse piece", async () => {
    const grid = makeEmptyGrid(8);
    for (const row of [2, 3]) {
      for (const column of [2, 3]) {
        grid[row][column] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
      }
    }
    const result = await render(<GameBoard grid={grid} badges={[]} boardSize={328} />);
    expect(result.queryAllByTestId(/^contour-corner-/)).toHaveLength(0);
  });

  it("puts every timer badge into the frozen cue while freeze is active (P1-5)", async () => {
    const grid = makeEmptyGrid(8);
    grid[0][0] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
    const badges: TimerBadgePlacement[] = [
      { pieceId: "a", position: { row: 0, column: 0 }, remainingTurns: 1, colorId: "cyan" },
    ];

    const result = await render(<GameBoard grid={grid} badges={badges} boardSize={328} frozen />);

    expect(result.getByTestId("timer-badge-a").props.accessibilityHint).toMatch(/frozen/i);
  });

  it("labels the board for screen readers", async () => {
    const result = await render(<GameBoard grid={makeEmptyGrid(8)} badges={[]} boardSize={328} />);
    expect(result.getByLabelText(/game board/i)).toBeTruthy();
  });

  it("renders a full board of rubble stably without warnings (P1-6)", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const grid = Array.from({ length: 8 }, (_, row) =>
      Array.from({ length: 8 }, (_unused, column): GridCell => ({
        kind: "rubble",
        explosionId: `e-${row}-${column}`,
      })),
    );

    const result = await render(<GameBoard grid={grid} badges={[]} boardSize={328} />);

    // Every cell is a rubble tile, board still exactly 64 cells, no console noise.
    expect(result.getAllByTestId(/^cell-\d+-\d+$/)).toHaveLength(64);
    expect(result.getAllByTestId(/^rubble-\d+-\d+$/)).toHaveLength(64);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    warn.mockRestore();
    error.mockRestore();
  });

  it("renders the explosion effect overlay over the rubble it produced", async () => {
    const grid = makeEmptyGrid(8);
    grid[4][4] = { kind: "rubble", explosionId: "e-1" };
    const plan = buildEffectPlan(
      [
        {
          type: "explosionStarted",
          explosionId: "e-1",
          pieceId: "piece-1",
          sourceCells: [{ row: 0, column: 0 }],
        },
        { type: "rubbleCreated", explosionId: "e-1", cells: [{ row: 4, column: 4 }] },
        { type: "scoreChanged", delta: -50, score: 0 },
      ],
      false,
    );

    // The overlay is a SIBLING of the board (so an effect plan never re-renders
    // the 64 cells), which is exactly how the game screen composes them.
    const result = await render(
      <>
        <GameBoard grid={grid} badges={[]} boardSize={328} />
        <EffectsLayer plan={plan} cellSize={38} reducedMotion={false} />
      </>,
    );

    // The rubble cell is drawn by the grid, and the burst overlay sits on top.
    expect(result.getByLabelText(/rubble.*row 5.*column 5/i)).toBeTruthy();
    expect(result.getByTestId("effects-layer")).toBeTruthy();
    expect(result.getAllByTestId("burst-cell")).toHaveLength(1);
  });
});

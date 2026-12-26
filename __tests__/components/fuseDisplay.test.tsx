import { render, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ComboIndicator } from "../../src/components/ComboIndicator";
import { DragGhost } from "../../src/components/DragGhost";
import { GameBoard } from "../../src/components/GameBoard";
import { cellLabel } from "../../src/components/GridCell/cellLabel";
import { HomeScreenView } from "../../src/components/HomeScreen";
import { PieceTray } from "../../src/components/PieceTray";
import { createEmptyBoard } from "../../src/domain/board";
import type { HandPiece } from "../../src/domain/gameTypes";

const HAND: HandPiece[] = [
  { handId: "hand-0-0", shapeId: "line3h", colorId: "cyan", live: false },
  { handId: "hand-0-1", shapeId: "lSmallMirrored", colorId: "purple", live: true },
  { handId: "hand-0-2", shapeId: "single", colorId: "amber", live: false },
];

describe("showing which pieces carry a fuse", () => {
  it("numbers the fuse cell of fuse pieces only, in the tray", async () => {
    const result = await render(
      <PieceTray hand={HAND} selectedHandId={null} onSelect={jest.fn()} fuseCountdown={6} />,
    );
    const marks = result.getAllByTestId(/^fuse-mark/, { includeHiddenElements: true });
    expect(marks).toHaveLength(1);
    // The first cell of this shape is its top row's second column.
    const cell = result.getByTestId("tray-mini-cell-hand-0-1-0-1", { includeHiddenElements: true });
    const mark = result.getByTestId("tray-fuse-hand-0-1", { includeHiddenElements: true });
    expect(within(mark).getByText("6", { includeHiddenElements: true })).toBeTruthy();
    const { top, left, width, height } = StyleSheet.flatten(cell.props.style);
    expect(StyleSheet.flatten(mark.props.style)).toMatchObject({ top, left, width, height });
    // Last, so no neighbouring cell is painted over the number.
    const siblings = mark.parent?.children ?? [];
    expect(siblings[siblings.length - 1]).toBe(mark);
    expect(result.getByTestId("tray-piece-hand-0-1").props.accessibilityLabel).toBe(
      "purple lSmallMirrored piece with fuse, 6 moves",
    );
    expect(result.getByTestId("tray-piece-hand-0-0").props.accessibilityLabel).toBe(
      "cyan line3h piece",
    );
  });

  it("keeps the number on the piece while it is dragged", async () => {
    const ghost = (fuseCountdown?: number) => (
      <DragGhost
        shapeId="lSmallMirrored"
        colorId="purple"
        cellSize={40}
        initialX={0}
        initialY={0}
        valid
        fuseCountdown={fuseCountdown}
      />
    );
    const result = await render(ghost(5));
    const cell = result.getByTestId("drag-ghost-cell-0-1", { includeHiddenElements: true });
    expect(within(cell).getByText("5", { includeHiddenElements: true })).toBeTruthy();
    await result.rerender(ghost());
    expect(result.queryByTestId("fuse-mark", { includeHiddenElements: true })).toBeNull();
  });

  it("says which board cell is the numbered one", async () => {
    const grid = createEmptyBoard();
    grid[2][2] = { kind: "timed", colorId: "cyan", pieceInstanceId: "p" };
    grid[2][3] = { kind: "timed", colorId: "cyan", pieceInstanceId: "p" };
    const result = await render(
      <GameBoard
        grid={grid}
        boardSize={328}
        badges={[
          { pieceId: "p", position: { row: 2, column: 2 }, remainingTurns: 4, colorId: "cyan" },
        ]}
      />,
    );
    expect(result.getByTestId("cell-2-2").props.accessibilityLabel).toBe(
      "cyan block with timer, 4 moves left, numbered block, row 3, column 3",
    );
    expect(result.getByTestId("cell-2-3").props.accessibilityLabel).toBe(
      "cyan block with timer, 4 moves left, row 3, column 4",
    );
    expect(cellLabel(grid[2][2], 2, 2, { numbered: true })).toContain("numbered block");
  });
});

describe("combo window", () => {
  it.each([
    [2, "Combo x3, survives 2 moves without a clear"],
    [1, "Combo x3, survives 1 move without a clear"],
    [0, "Combo x3, ends unless the next move clears"],
  ])("shows %i moves left", async (movesLeft, label) => {
    const result = await render(<ComboIndicator combo={3} movesLeft={movesLeft} />);
    expect(result.getByTestId("combo-indicator").props.accessibilityLabel).toBe(label);
    expect(result.queryAllByTestId("combo-pip-on")).toHaveLength(movesLeft);
    expect(result.queryAllByTestId("combo-pip-off")).toHaveLength(2 - movesLeft);
  });
});

describe("classic best on Home", () => {
  const home = (classicBestScore: number) => (
    <HomeScreenView
      bestScore={120}
      classicBestScore={classicBestScore}
      canContinue={false}
      onPlay={jest.fn()}
      onContinue={jest.fn()}
      onSettings={jest.fn()}
      onHowToPlay={jest.fn()}
      onProgress={jest.fn()}
      onPrivacy={jest.fn()}
    />
  );

  it("appears only for a player who has one", async () => {
    const result = await render(home(14200));
    expect(result.getByTestId("classic-best")).toHaveTextContent("CLASSIC BEST 14,200");
    expect(result.getByTestId("home-score-readout").props.accessibilityLabel).toBe(
      "Best score 120. Classic best 14,200",
    );
    await result.rerender(home(0));
    expect(result.queryByTestId("classic-best")).toBeNull();
  });
});

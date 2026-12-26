import { act, fireEvent, render } from "@testing-library/react-native";

import { ResultsView, type RunStats } from "../../src/components/ResultsScreen";

const stats: RunStats = {
  score: 14200,
  bestCombo: 12,
  linesCleared: 48,
  piecesPlaced: 210,
  piecesDefused: 156,
  explosions: 22,
  rubbleCleared: 89,
};

describe("ResultsView", () => {
  it("renders the run's V1 statistics and best score without legacy rewards", async () => {
    const result = await render(
      <ResultsView
        stats={stats}
        bestScore={20000}
        onPlayAgain={jest.fn()}
        onHome={jest.fn()}
        reducedMotion
      />,
    );
    expect(result.getByTestId("results-score").props.children).toBe("14,200");
    expect(result.getByTestId("results-best").props.children).toEqual(["BEST: ", "20,000"]);
    expect(result.queryByText(/bolts/i)).toBeNull();
    expect(result.queryByTestId("double-bolts-button")).toBeNull();
    expect(result.getByText("x12")).toBeTruthy();
    expect(result.getByText("48")).toBeTruthy();
    expect(result.getByText("156")).toBeTruthy();
    expect(result.getByText("22")).toBeTruthy();
    expect(result.getByText("89")).toBeTruthy();
    expect(result.getByTestId("reactor-background")).toBeTruthy();
  });

  it("fires Play Again and Home", async () => {
    const onPlayAgain = jest.fn();
    const onHome = jest.fn();
    const result = await render(
      <ResultsView stats={stats} bestScore={0} onPlayAgain={onPlayAgain} onHome={onHome} />,
    );
    await fireEvent.press(result.getByTestId("play-again-button"));
    await fireEvent.press(result.getByTestId("results-home-button"));
    expect(onPlayAgain).toHaveBeenCalledTimes(1);
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it("keeps large final and best scores on one stable line", async () => {
    const result = await render(
      <ResultsView
        stats={{ ...stats, score: 999_999 }}
        bestScore={1_019_999}
        onPlayAgain={jest.fn()}
        onHome={jest.fn()}
        reducedMotion
      />,
    );
    expect(result.getByTestId("results-score")).toHaveTextContent("999,999");
    expect(result.getByTestId("results-score").props.numberOfLines).toBe(1);
    expect(result.getByTestId("results-score").props.adjustsFontSizeToFit).toBe(true);
    expect(result.getByTestId("results-best").props.numberOfLines).toBe(1);
  });

  const ended = (score: number, bestScore: number, classic = false, previousBest?: number) =>
    render(
      <ResultsView
        stats={{ ...stats, score }}
        bestScore={bestScore}
        previousBest={previousBest}
        classic={classic}
        onPlayAgain={jest.fn()}
        onHome={jest.fn()}
        reducedMotion
      />,
    );

  it("shows the stars earned and the nearest thing to beat", async () => {
    const nearStar = await ended(900, 2_864);
    expect(nearStar.getByLabelText("No stars")).toBeTruthy();
    expect(nearStar.getByTestId("results-next")).toHaveTextContent("100 to your first star");
    const nearBest = await ended(1_200, 1_300);
    expect(nearBest.getByLabelText("1 of 3 stars")).toBeTruthy();
    expect(nearBest.getByTestId("results-next")).toHaveTextContent("100 to your best");
    expect((await ended(2_950, 9_000)).getByTestId("results-next")).toHaveTextContent(
      "50 to the next star",
    );
    expect((await ended(3_200, 3_200, false, 3_000)).getByTestId("results-next")).toHaveTextContent(
      "NEW BEST!",
    );
  });

  it("does not call a score that only equals the old best a new best", async () => {
    expect(
      (await ended(3_200, 3_200, false, 3_200)).getByTestId("results-next"),
    ).not.toHaveTextContent("NEW BEST!");
  });

  it("gives a run from the old rules no stars", async () => {
    const result = await ended(1_200, 2_864, true);
    expect(result.queryByTestId("results-stars")).toBeNull();
    expect(result.getByTestId("results-next")).toHaveTextContent("1,664 to your best");
  });

  it("claims no new best for a run that scored nothing", async () => {
    expect((await ended(0, 0)).getByTestId("results-next")).toHaveTextContent(
      "1,000 to your first star",
    );
  });

  it("counts the score up while the buttons already work", async () => {
    jest.useFakeTimers();
    const onPlayAgain = jest.fn();
    const result = await render(
      <ResultsView stats={stats} bestScore={0} onPlayAgain={onPlayAgain} onHome={jest.fn()} />,
    );
    expect(result.getByTestId("results-score")).not.toHaveTextContent("14,200");
    expect(result.getByLabelText("Final score 14,200")).toBeTruthy();
    await fireEvent.press(result.getByTestId("play-again-button"));
    expect(onPlayAgain).toHaveBeenCalledTimes(1);
    await act(() => jest.advanceTimersByTime(1_000));
    expect(result.getByTestId("results-score")).toHaveTextContent("14,200");
    jest.useRealTimers();
  });
});

import { act, fireEvent, render } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";

import { ScoreHeader } from "../../src/components/ScoreHeader";
import { scoreMotionForImpact } from "../../src/components/ScoreHeader/ScoreHeader";
import { resolveRunGoal } from "../../src/ui/runGoal";
import type { ScoreImpact } from "../../src/ui/scoreImpact";

function impact(id: string, turn: number, level: 1 | 2 | 3, delta: number): ScoreImpact {
  return { id, turn, level, delta, reason: level === 1 ? "singleClear" : "multiClear" };
}

describe("ScoreHeader", () => {
  it("renders the best score label and both score values", async () => {
    const result = await render(
      <ScoreHeader score={1234} best={9876} combo={0} comboMovesLeft={2} onPause={jest.fn()} />,
    );
    expect(result.getByText("BEST")).toBeTruthy();
    expect(result.getByText("9,876")).toBeTruthy();
    expect(result.getByText("1,234")).toBeTruthy();
  });

  it("renders a non-zero best from its prop with an accessible label", async () => {
    const result = await render(
      <ScoreHeader score={0} best={42_130} combo={0} comboMovesLeft={2} onPause={jest.fn()} />,
    );
    const best = result.getByTestId("best-value");
    expect(best).toHaveTextContent("42,130");
    expect(best.props.accessibilityLabel).toBe("Best score 42,130");
  });

  it("keeps the score and best accessibility labels intact", async () => {
    const result = await render(
      <ScoreHeader score={555} best={9876} combo={0} comboMovesLeft={2} onPause={jest.fn()} />,
    );
    expect(result.getByLabelText("Score 555")).toBeTruthy();
    expect(result.getByLabelText("Best score 9,876")).toBeTruthy();
    expect(result.getByLabelText("Pause")).toBeTruthy();
  });

  it("guards against overlap at large text scale (shrink-to-fit + capped scaling)", async () => {
    const result = await render(
      <ScoreHeader score={1234} best={9876} combo={0} comboMovesLeft={2} onPause={jest.fn()} />,
    );
    const score = result.getByTestId("score-value");
    // The current score shrinks to fit its column and caps runaway OS scaling
    // rather than overflowing into the side columns.
    expect(score.props.numberOfLines).toBe(1);
    expect(score.props.adjustsFontSizeToFit).toBe(true);
    expect(score.props.maxFontSizeMultiplier).toBeLessThanOrEqual(1.5);
    // The best value stays on one line so it can't wrap into the score.
    expect(result.getByTestId("best-value").props.numberOfLines).toBe(1);
  });

  it("formats six-digit values inside one authored HUD rail", async () => {
    const result = await render(
      <ScoreHeader
        score={999_999}
        best={10_199}
        combo={0}
        comboMovesLeft={2}
        onPause={jest.fn()}
      />,
    );
    expect(result.getByTestId("score-value")).toHaveTextContent("999,999");
    expect(result.getByTestId("best-value")).toHaveTextContent("10,199");
    expect(result.getByTestId("hud-top-rail")).toBeTruthy();
    expect(result.getByTestId("hud-baseline")).toBeTruthy();
    expect(result.getByTestId("hud-score-cluster")).toBeTruthy();
  });

  it("hides the combo indicator at combo 0", async () => {
    const result = await render(
      <ScoreHeader score={0} best={0} combo={0} comboMovesLeft={2} onPause={jest.fn()} />,
    );
    expect(result.queryByTestId("combo-indicator")).toBeNull();
  });

  it("shows the combo indicator when the combo is active", async () => {
    const result = await render(
      <ScoreHeader score={0} best={0} combo={2} comboMovesLeft={2} onPause={jest.fn()} />,
    );
    expect(result.getByTestId("combo-indicator")).toBeTruthy();
    expect(result.getByText("x2")).toBeTruthy();
  });

  it("fires onPause when the pause button is pressed", async () => {
    const onPause = jest.fn();
    const result = await render(
      <ScoreHeader score={0} best={0} combo={0} comboMovesLeft={2} onPause={onPause} />,
    );
    await fireEvent.press(result.getByTestId("pause-button"));
    expect(onPause).toHaveBeenCalledTimes(1);
  });

  it("scales the score impulse with the committed impact level", () => {
    expect(scoreMotionForImpact(2).scaleTo).toBeGreaterThan(scoreMotionForImpact(1).scaleTo);
    expect(scoreMotionForImpact(3).scaleTo).toBeGreaterThan(scoreMotionForImpact(2).scaleTo);
    expect(Math.abs(scoreMotionForImpact(3).lift)).toBeGreaterThan(
      Math.abs(scoreMotionForImpact(1).lift),
    );
  });

  it("keeps the newest score event authoritative after rapid animation completion", async () => {
    jest.useFakeTimers();
    const result = await render(
      <ScoreHeader
        score={0}
        best={0}
        combo={0}
        comboMovesLeft={2}
        onPause={jest.fn()}
        reducedMotion={false}
      />,
    );
    await result.rerender(
      <ScoreHeader
        score={120}
        best={120}
        combo={1}
        comboMovesLeft={2}
        impact={impact("first", 1, 1, 120)}
        onPause={jest.fn()}
        reducedMotion={false}
      />,
    );
    await result.rerender(
      <ScoreHeader
        score={440}
        best={440}
        combo={2}
        comboMovesLeft={2}
        impact={impact("second", 2, 2, 320)}
        onPause={jest.fn()}
        reducedMotion={false}
      />,
    );

    expect(result.getByTestId("score-value").props.accessibilityHint).toBe("Increased by 320");
    await act(() => jest.advanceTimersByTime(5_000));
    expect(result.getByTestId("score-value").props.accessibilityHint).toBe("Increased by 320");
    jest.useRealTimers();
  });

  it("counts the score up on screen but always speaks the final score", async () => {
    jest.useFakeTimers();
    const header = (score: number) => (
      <ScoreHeader score={score} best={0} combo={0} comboMovesLeft={2} onPause={jest.fn()} />
    );
    const result = await render(header(100));
    await result.rerender(header(400));
    expect(result.getByTestId("score-value")).not.toHaveTextContent("400");
    expect(result.getByLabelText("Score 400")).toBeTruthy();
    await act(() => jest.advanceTimersByTime(1_000));
    expect(result.getByTestId("score-value")).toHaveTextContent("400");
    jest.useRealTimers();
  });

  it("keeps the same room for the combo whether or not one is running", async () => {
    const slotHeight = async (combo: number) => {
      const result = await render(
        <ScoreHeader score={0} best={0} combo={combo} comboMovesLeft={2} onPause={jest.fn()} />,
      );
      const slot = result.getByTestId("combo-slot");
      return (StyleSheet.flatten(slot.props.style as ViewStyle) as ViewStyle).height;
    };
    expect(await slotHeight(0)).toBeGreaterThan(0);
    expect(await slotHeight(3)).toBe(await slotHeight(0));
  });

  it("shows the run target under the score", async () => {
    const result = await render(
      <ScoreHeader
        score={1_200}
        best={0}
        combo={0}
        comboMovesLeft={2}
        goal={resolveRunGoal({ score: 1_200, best: 0, classic: false })}
        onPause={jest.fn()}
      />,
    );
    expect(result.getByLabelText("1 star. Next star at 3,000")).toBeTruthy();
  });

  // Jest has no layout engine, so this adds up the authored sizes. Before the
  // target row the header was 82 px, and 84 px at 130% text, without a combo;
  // on a 360x640 phone every extra pixel comes off the board.
  it.each([
    [1, 82],
    [1.3, 84.3],
  ])("grows at most 8 px at text scale %d, combo or not", async (textScale, before) => {
    const result = await render(
      <ScoreHeader
        score={1_200}
        best={9_876}
        combo={3}
        comboMovesLeft={2}
        goal={resolveRunGoal({ score: 1_200, best: 9_876, classic: false })}
        onPause={jest.fn()}
        reducedMotion
      />,
    );
    const style = (id: string) =>
      StyleSheet.flatten(result.getByTestId(id).props.style as ViewStyle & { lineHeight: number });
    const line = (id: string) =>
      style(id).lineHeight *
      Math.min(textScale, result.getByTestId(id).props.maxFontSizeMultiplier as number);
    const bestLabel = 12 * Math.min(textScale, 1.3);
    const left = bestLabel + line("best-value") + Number(style("combo-slot").height);
    const centre = line("score-value") + Number(style("goal-row").height);
    const header = style("score-header");
    const height = Math.max(
      Number(header.minHeight),
      Math.max(left, centre) + Number(header.paddingTop) + Number(header.paddingBottom),
    );
    expect(height - before).toBeLessThanOrEqual(8);
  });
});

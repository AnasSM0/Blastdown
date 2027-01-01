import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { RunEndPanel, CONTINUE_NO_AD_LINE } from "../../src/components/modals/RunEndPanel";
import { spacing } from "../../src/ui/theme";

function panel(overrides: Partial<Parameters<typeof RunEndPanel>[0]> = {}) {
  const onPlayAgain = jest.fn();
  const onResults = jest.fn();
  const view = render(
    <RunEndPanel
      score={4_120}
      previousBest={3_000}
      onPlayAgain={onPlayAgain}
      onResults={onResults}
      reducedMotion
      {...overrides}
    />,
  );
  return { view, onPlayAgain, onResults };
}

describe("RunEndPanel", () => {
  it("says why the run ended, the score, where it stands and both ways on", async () => {
    const result = await panel().view;
    expect(result.getByTestId("run-end-panel")).toHaveTextContent(/NO SPACE LEFT/);
    expect(result.getByTestId("run-end-panel")).toHaveTextContent(/4,120/);
    expect(result.getByTestId("run-end-standing")).toHaveTextContent("NEW BEST!");
    expect(result.getByTestId("run-end-play-again")).toHaveTextContent("PLAY AGAIN");
    expect(result.getByTestId("run-end-results")).toHaveTextContent("see results");
  });

  it("does not call a score that only equals the best a new best", async () => {
    const result = await panel({ score: 3_000, previousBest: 3_000 }).view;
    expect(result.getByTestId("run-end-standing")).not.toHaveTextContent("NEW BEST!");
  });

  it("says how far short of the best a run fell, in the spec's words", async () => {
    const result = await panel({ score: 4_120, previousBest: 5_300 }).view;
    expect(result.getByTestId("run-end-standing")).toHaveTextContent("1,180 short of your best");
  });

  it("says nothing about the best when the score only equals it", async () => {
    const result = await panel({ score: 3_000, previousBest: 3_000 }).view;
    expect(result.getByTestId("run-end-standing")).toHaveTextContent("");
  });

  it("keeps its buttons above the phone's navigation bar", async () => {
    const result = await render(
      <SafeAreaInsetsContext.Provider value={{ top: 24, right: 0, bottom: 48, left: 0 }}>
        <RunEndPanel
          score={10}
          previousBest={20}
          onPlayAgain={jest.fn()}
          onResults={jest.fn()}
          reducedMotion
        />
      </SafeAreaInsetsContext.Provider>,
    );
    const sheet = StyleSheet.flatten(result.getByTestId("run-end-sheet").props.style) as ViewStyle;
    expect(sheet.paddingBottom).toBe(spacing.xl + 48);
  });

  it("plays again once, however fast it is pressed twice", async () => {
    const { view, onPlayAgain, onResults } = panel();
    const result = await view;
    await fireEvent.press(result.getByTestId("run-end-play-again"));
    await fireEvent.press(result.getByTestId("run-end-play-again"));
    expect(onPlayAgain).toHaveBeenCalledTimes(1);
    expect(onResults).not.toHaveBeenCalled();
  });

  it("opens the results once, however fast it is pressed twice", async () => {
    const { view, onPlayAgain, onResults } = panel();
    const result = await view;
    await fireEvent.press(result.getByTestId("run-end-results"));
    await fireEvent.press(result.getByTestId("run-end-results"));
    expect(onResults).toHaveBeenCalledTimes(1);
    expect(onPlayAgain).not.toHaveBeenCalled();
  });

  describe("the continue (stage 4a)", () => {
    it("shows CONTINUE above PLAY AGAIN when a continue is offered", async () => {
      const result = await panel({ continueOffer: { noAd: false, onContinue: jest.fn() } }).view;

      expect(result.getByTestId("run-end-continue")).toHaveTextContent(/CONTINUE/);
      expect(result.getByTestId("run-end-panel")).toHaveTextContent(
        /Watch an ad to blast open space/,
      );
      const order = result
        .getAllByRole("button")
        .map((button) => button.props.testID as string | undefined);
      expect(order.indexOf("run-end-continue")).toBeGreaterThanOrEqual(0);
      expect(order.indexOf("run-end-continue")).toBeLessThan(order.indexOf("run-end-play-again"));
    });

    it("CONTINUE shows it is busy while its advertisement is on the way (final review)", async () => {
      const result = await panel({
        disabled: true,
        continueOffer: { noAd: false, pending: true, onContinue: jest.fn() },
      }).view;

      const button = result.getByTestId("run-end-continue");
      expect(button.props.accessibilityState).toEqual({ disabled: true, busy: true });
      expect(button).toHaveStyle({ opacity: 0.6 });
    });

    // Retest leftover R5 (2027-01-01): Android recomputes the spoken state only
    // when the new state names `busy`, so a state that leaves it out kept
    // "busy" on CONTINUE, and on TRY AGAIN, which reuses the same native view.
    it("CONTINUE and TRY AGAIN say not busy, in so many words, once the wait is over", async () => {
      const onContinue = jest.fn();
      const props = {
        score: 4_120,
        previousBest: 3_000,
        onPlayAgain: jest.fn(),
        onResults: jest.fn(),
        reducedMotion: true,
      };
      const result = await render(
        <RunEndPanel
          {...props}
          disabled
          continueOffer={{ noAd: false, pending: true, onContinue }}
        />,
      );
      expect(result.getByTestId("run-end-continue").props.accessibilityState.busy).toBe(true);

      // The advertisement was closed early: CONTINUE again, no longer busy.
      await result.rerender(<RunEndPanel {...props} continueOffer={{ noAd: false, onContinue }} />);
      expect(result.getByTestId("run-end-continue").props.accessibilityState.busy).toBe(false);

      // None came in time: TRY AGAIN, not busy.
      await result.rerender(<RunEndPanel {...props} continueOffer={{ noAd: true, onContinue }} />);
      expect(result.getByTestId("run-end-try-again").props.accessibilityState.busy).toBe(false);
    });

    it("shows no CONTINUE without an offer", async () => {
      const result = await panel().view;

      expect(result.queryByTestId("run-end-continue")).toBeNull();
      expect(result.queryByTestId("run-end-no-ad")).toBeNull();
      expect(result.getByTestId("run-end-panel")).not.toHaveTextContent(/Watch an ad/);
    });

    // Device playtest item D1: no advertisement came in time, so the button
    // says so and tries again.
    it("shows the no-ad line on a TRY AGAIN button in place of CONTINUE", async () => {
      const onContinue = jest.fn();
      const result = await panel({ continueOffer: { noAd: true, onContinue } }).view;

      expect(result.queryByTestId("run-end-continue")).toBeNull();
      expect(result.getByTestId("run-end-no-ad")).toHaveTextContent(CONTINUE_NO_AD_LINE);
      await fireEvent.press(result.getByTestId("run-end-try-again"));
      expect(onContinue).toHaveBeenCalledTimes(1);
    });

    it("PLAY AGAIN still works after CONTINUE was tapped and came back", async () => {
      const onContinue = jest.fn();
      const { view, onPlayAgain } = panel({ continueOffer: { noAd: false, onContinue } });
      const result = await view;

      await fireEvent.press(result.getByTestId("run-end-continue"));
      expect(onContinue).toHaveBeenCalledTimes(1);
      // The advertisement was closed early: the same panel, the offer still there.
      await fireEvent.press(result.getByTestId("run-end-continue"));
      expect(onContinue).toHaveBeenCalledTimes(2);
      await fireEvent.press(result.getByTestId("run-end-play-again"));
      expect(onPlayAgain).toHaveBeenCalledTimes(1);
    });

    it("does not continue while something else owns the screen", async () => {
      const onContinue = jest.fn();
      const result = await panel({ continueOffer: { noAd: false, onContinue }, disabled: true })
        .view;

      await fireEvent.press(result.getByTestId("run-end-continue"));
      expect(onContinue).not.toHaveBeenCalled();
    });

    // Retest leftover R2: an exit that could not leave (the advertisement had
    // begun to show) must not stop both exits for good.
    it("an exit that did not act leaves both exits open to a later tap", async () => {
      const onPlayAgain = jest.fn().mockReturnValueOnce(false);
      const onResults = jest.fn();
      const result = await render(
        <RunEndPanel
          score={4_120}
          previousBest={3_000}
          onPlayAgain={onPlayAgain}
          onResults={onResults}
          reducedMotion
        />,
      );

      await fireEvent.press(result.getByTestId("run-end-play-again"));
      await fireEvent.press(result.getByTestId("run-end-results"));
      expect(onPlayAgain).toHaveBeenCalledTimes(1);
      expect(onResults).toHaveBeenCalledTimes(1);
    });

    it("keeps the exits open while only CONTINUE is held", async () => {
      const onContinue = jest.fn();
      const { view, onPlayAgain } = panel({
        disabled: true,
        exitsDisabled: false,
        continueOffer: { noAd: false, pending: true, onContinue },
      });
      const result = await view;

      expect(result.getByTestId("run-end-play-again").props.accessibilityState.disabled).toBe(
        false,
      );
      await fireEvent.press(result.getByTestId("run-end-continue"));
      expect(onContinue).not.toHaveBeenCalled();
      await fireEvent.press(result.getByTestId("run-end-play-again"));
      expect(onPlayAgain).toHaveBeenCalledTimes(1);
    });

    it("does not continue once PLAY AGAIN has been chosen", async () => {
      const onContinue = jest.fn();
      const result = await panel({ continueOffer: { noAd: false, onContinue } }).view;

      await fireEvent.press(result.getByTestId("run-end-play-again"));
      await fireEvent.press(result.getByTestId("run-end-continue"));
      expect(onContinue).not.toHaveBeenCalled();
    });
  });
});

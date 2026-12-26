import { fireEvent, render } from "@testing-library/react-native";

import { RunEndPanel } from "../../src/components/modals/RunEndPanel";

function panel(overrides: Partial<Parameters<typeof RunEndPanel>[0]> = {}) {
  const onPlayAgain = jest.fn();
  const onResults = jest.fn();
  const view = render(
    <RunEndPanel
      score={4_120}
      previousBest={3_000}
      classic={false}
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
});

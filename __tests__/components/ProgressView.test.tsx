import { fireEvent, render, within } from "@testing-library/react-native";

import { ProgressView } from "../../src/components/Progress/ProgressView";
import type { DailyResult } from "../../src/services/storage/schemas";
import { defaultProfile } from "../../src/services/storage/schemas";

function result(stars: 0 | 1 | 2 | 3, finished = true): DailyResult {
  return { score: 2_000, stars, finished, allPlaced: finished };
}

const PROFILE = {
  ...defaultProfile(0),
  totalRuns: 48,
  piecesPlaced: 2_310,
  linesCleared: 512,
  piecesDefused: 96,
  explosions: 7,
  rubbleCleared: 30,
  bestCombo: 6,
  bestScore: 5_300,
};

function progress(overrides: Partial<Parameters<typeof ProgressView>[0]> = {}) {
  return render(
    <ProgressView
      profile={PROFILE}
      results={{
        "2026-10-05": result(1),
        "2026-12-22": result(2),
        "2026-12-23": result(0, false),
      }}
      streak={{ current: 5, longest: 12 }}
      today="2026-12-26"
      onBack={jest.fn()}
      reducedMotion
      {...overrides}
    />,
  );
}

describe("ProgressView", () => {
  it("is headed MY PROGRESS and shows the streak and the longest", async () => {
    const view = await progress();
    expect(view.getByText("MY PROGRESS")).toBeTruthy();
    expect(view.getByTestId("progress-streak")).toHaveTextContent("Streak 5 days");
    expect(view.getByTestId("progress-longest")).toHaveTextContent("Longest 12 days");
  });

  it("says 1 day, not 1 days", async () => {
    const view = await progress({ streak: { current: 1, longest: 1 } });
    expect(view.getByTestId("progress-streak")).toHaveTextContent("Streak 1 day");
    expect(view.getByTestId("progress-longest")).toHaveTextContent("Longest 1 day");
  });

  it("opens on the newest month and steps back only as far as the oldest kept", async () => {
    const view = await progress();
    const older = view.getByTestId("progress-older-month");
    const newer = view.getByTestId("progress-newer-month");
    expect(view.getByTestId("progress-month-title")).toHaveTextContent("December 2026");
    expect(newer.props.accessibilityState.disabled).toBe(true);
    expect(older.props.accessibilityState.disabled).toBe(false);

    await fireEvent.press(older);
    expect(view.getByTestId("progress-month-title")).toHaveTextContent("November 2026");
    await fireEvent.press(view.getByTestId("progress-older-month"));
    expect(view.getByTestId("progress-month-title")).toHaveTextContent("October 2026");
    expect(view.getByTestId("progress-older-month").props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(view.getByTestId("progress-older-month"));
    expect(view.getByTestId("progress-month-title")).toHaveTextContent("October 2026");

    await fireEvent.press(view.getByTestId("progress-newer-month"));
    expect(view.getByTestId("progress-month-title")).toHaveTextContent("November 2026");
  });

  it("names each day for a screen reader", async () => {
    const view = await progress({
      results: { "2026-12-22": result(2), "2026-12-23": result(0, false), "2026-12-25": result(1) },
    });
    expect(view.getByLabelText("22 December, 2 stars")).toBeTruthy();
    expect(view.getByLabelText("23 December, started")).toBeTruthy();
    expect(view.getByLabelText("24 December, nothing kept")).toBeTruthy();
    expect(view.getByLabelText("25 December, 1 star")).toBeTruthy();
    expect(view.getByLabelText("26 December, today, nothing kept")).toBeTruthy();
  });

  it("lists exactly the normal-run totals, headed as such", async () => {
    const view = await progress();
    const totals = view.getByTestId("progress-totals");
    expect(within(totals).getByText("IN NORMAL RUNS")).toBeTruthy();
    const rows = within(totals)
      .getAllByTestId(/^progress-total-/)
      .map((row) => String(row.props.testID).replace("progress-total-", ""));
    expect(rows).toEqual([
      "runs-played",
      "pieces-placed",
      "lines-cleared",
      "fuses-defused",
      "best-combo",
      "best-score",
    ]);
    expect(view.getByTestId("progress-total-runs-played")).toHaveTextContent("Runs played48");
    expect(view.getByTestId("progress-total-pieces-placed")).toHaveTextContent(
      "Pieces placed2,310",
    );
    expect(view.getByTestId("progress-total-lines-cleared")).toHaveTextContent("Lines cleared512");
    expect(view.getByTestId("progress-total-fuses-defused")).toHaveTextContent("Fuses defused96");
    expect(view.getByTestId("progress-total-best-combo")).toHaveTextContent("Best combox6");
    expect(view.getByTestId("progress-total-best-score")).toHaveTextContent("Best score5,300");
    expect(view.queryByText(/explosion|rubble/i)).toBeNull();
  });

  it("shows zeros for a new player with no Daily kept", async () => {
    const view = await progress({
      profile: defaultProfile(0),
      results: {},
      streak: { current: 0, longest: 0 },
    });
    expect(view.getByTestId("progress-streak")).toHaveTextContent("Streak 0 days");
    expect(view.getByTestId("progress-total-runs-played")).toHaveTextContent("Runs played0");
    expect(view.getByTestId("progress-total-best-combo")).toHaveTextContent("Best combox0");
    expect(view.getByTestId("progress-month-title")).toHaveTextContent("December 2026");
    expect(view.getByTestId("progress-older-month").props.accessibilityState.disabled).toBe(true);
  });

  it("goes back from its back button", async () => {
    const onBack = jest.fn();
    const view = await progress({ onBack });
    await fireEvent.press(view.getByTestId("progress-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

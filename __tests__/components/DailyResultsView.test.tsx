import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import {
  DailyResultsView,
  type DailyResultsViewProps,
} from "../../src/components/DailyResults/DailyResultsView";
import { shareLine } from "../../src/ui/dailyCopy";
import { colors } from "../../src/ui/theme";

type View = Awaited<ReturnType<typeof render>>;

function props(patch: Partial<DailyResultsViewProps> = {}): DailyResultsViewProps {
  return {
    date: "2026-12-22",
    practice: false,
    score: 4_120,
    stars: 2,
    streak: { count: 6, restarted: false },
    piecesPlaced: 33,
    pieceCount: 33,
    linesCleared: 14,
    bestCombo: 4,
    offer: null,
    restoreFailed: false,
    restorePending: false,
    askReminder: false,
    milestone: null,
    allPlacedStar: false,
    onRestore: jest.fn(),
    onReminder: jest.fn(),
    onShare: jest.fn(),
    onPractice: jest.fn(),
    onHome: jest.fn(),
    reducedMotion: true,
    ...patch,
  };
}

async function show(patch: Partial<DailyResultsViewProps> = {}) {
  const all = props(patch);
  const view = await render(<DailyResultsView {...all} />);
  return { ...all, view };
}

function background(view: View, testID: string) {
  return StyleSheet.flatten(view.getByTestId(testID).props.style).backgroundColor;
}

describe("DailyResultsView", () => {
  it("a scored try: title, date, score, stars and the TODAY panel", async () => {
    const { view } = await show();
    expect(view.getByText("DAILY COMPLETE")).toBeTruthy();
    expect(view.getByText("Tue 22 Dec")).toBeTruthy();
    expect(view.getByTestId("daily-results-score").props.children).toBe("4,120");
    expect(view.getByTestId("daily-results-stars").props.accessibilityLabel).toBe("2 of 3 stars");
    expect(view.getByText("TODAY")).toBeTruthy();
    expect(view.getByTestId("daily-results-streak").props.children).toBe("6 days");
    expect(view.getByTestId("daily-results-pieces").props.children).toBe("33 / 33");
    expect(view.getByTestId("daily-results-lines").props.children).toBe("14");
    expect(view.getByTestId("daily-results-combo").props.children).toBe("x4");
  });

  it("the streak row reads 1 day, or New streak: 1 after a break", async () => {
    const first = await show({ streak: { count: 1, restarted: false } });
    expect(first.view.getByTestId("daily-results-streak").props.children).toBe("1 day");
    await first.view.unmount();
    const after = await show({ streak: { count: 1, restarted: true } });
    expect(after.view.getByTestId("daily-results-streak").props.children).toBe("New streak: 1");
  });

  it("a try stuck early shows the pieces it reached", async () => {
    const { view } = await show({ piecesPlaced: 21 });
    expect(view.getByTestId("daily-results-pieces").props.children).toBe("21 / 33");
  });

  it("SHARE is amber and PRACTICE outlined, side by side; HOME is plain", async () => {
    const { view, onShare, onPractice, onHome } = await show();
    expect(background(view, "daily-share")).toBe(colors.accent);
    expect(background(view, "daily-results-practice")).not.toBe(colors.accent);
    await fireEvent.press(view.getByTestId("daily-share"));
    await fireEvent.press(view.getByTestId("daily-results-practice"));
    await fireEvent.press(view.getByTestId("daily-results-home"));
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onPractice).toHaveBeenCalledTimes(1);
    expect(onHome).toHaveBeenCalledTimes(1);
  });

  it("a practice try: PRACTICE COMPLETE, no streak row, no share, PRACTICE AGAIN alone", async () => {
    const { view } = await show({ practice: true, streak: null });
    expect(view.getByText("PRACTICE COMPLETE")).toBeTruthy();
    expect(view.queryByTestId("daily-results-streak")).toBeNull();
    expect(view.queryByTestId("daily-share")).toBeNull();
    expect(view.getByText("PRACTICE AGAIN")).toBeTruthy();
    expect(background(view, "daily-results-practice")).toBe(colors.accent);
  });

  // Seen on the emulator: alone in the column, the button took flex: 1 from the
  // side-by-side style and grew to fill most of the screen.
  it("PRACTICE AGAIN alone keeps its button height and does not fill the screen", async () => {
    const { view } = await show({ practice: true, streak: null });
    const style = StyleSheet.flatten(view.getByTestId("daily-results-practice").props.style);
    expect(style.flex ?? 0).toBe(0);
    expect(style.flexGrow ?? 0).toBe(0);
    expect(style.minHeight).toBe(52);
  });

  it("asks about the reminder with YES and NO THANKS", async () => {
    const { view, onReminder } = await show({ askReminder: true });
    expect(view.getByText("Remind me tomorrow?")).toBeTruthy();
    expect(background(view, "daily-reminder-yes")).toBe(colors.accent);
    await fireEvent.press(view.getByTestId("daily-reminder-no"));
    expect(onReminder).toHaveBeenCalledWith(false);
    await fireEvent.press(view.getByTestId("daily-reminder-yes"));
    expect(onReminder).toHaveBeenLastCalledWith(true);
  });

  it("shows the restore offer instead of the reminder question when both apply", async () => {
    const { view, onRestore } = await show({
      askReminder: true,
      offer: { count: 12, endsToday: true },
      streak: { count: 1, restarted: true },
    });
    expect(view.queryByText("Remind me tomorrow?")).toBeNull();
    expect(view.getByTestId("daily-offer")).toBeTruthy();
    expect(view.getByText("AD")).toBeTruthy();
    await fireEvent.press(view.getByTestId("daily-restore"));
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it("a milestone shows the celebration", async () => {
    const { view } = await show({ milestone: 7, streak: { count: 7, restarted: false } });
    expect(view.getByTestId("praise-text").props.children).toBe("7-DAY STREAK!");
    expect(view.getByTestId("daily-results-streak").props.children).toBe("7 days");
  });
});

describe("the first star for placing every piece", () => {
  it("says why under the stars when every piece earned it", async () => {
    const { view } = await show({ stars: 1, score: 1_923, allPlacedStar: true });
    expect(view.getByTestId("daily-results-all-placed").props.children).toBe("All 33 placed");
    expect(view.getByTestId("daily-results-stars").props.accessibilityLabel).toBe("1 of 3 stars");
  });

  it("names the version's own piece count", async () => {
    const { view } = await show({
      stars: 1,
      pieceCount: 36,
      piecesPlaced: 36,
      allPlacedStar: true,
    });
    expect(view.getByTestId("daily-results-all-placed").props.children).toBe("All 36 placed");
  });

  it("shows no such line otherwise", async () => {
    const { view } = await show({ allPlacedStar: false });
    expect(view.queryByTestId("daily-results-all-placed")).toBeNull();
    expect(view.queryByText(/^All \d+ placed$/)).toBeNull();
  });
});

describe("the share line", () => {
  it("is exactly the approved sentence", () => {
    expect(shareLine("2026-12-22", 2, 4_120, 5)).toBe(
      "BlastDown Daily, 22 Dec: 2 of 3 stars, 4,120. Streak 5.",
    );
  });
});

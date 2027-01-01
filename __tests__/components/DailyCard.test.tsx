import { fireEvent, render } from "@testing-library/react-native";

import { DailyCard, type DailyCardProps } from "../../src/components/DailyCard";
import { weekDots } from "../../src/ui/dailyCopy";

const BUTTONS = ["daily-play", "daily-continue", "daily-practice", "daily-restore"] as const;

function props(patch: Partial<DailyCardProps> = {}): DailyCardProps {
  return {
    status: "ready",
    date: "2026-12-22",
    streak: 5,
    week: weekDots("2026-12-22", {}),
    piecesLeft: null,
    todayResult: null,
    nextPuzzleMs: null,
    canPractice: false,
    offer: null,
    restoreFailed: false,
    onPlay: jest.fn(),
    onContinue: jest.fn(),
    onPractice: jest.fn(),
    onRestore: jest.fn(),
    reducedMotion: true,
    ...patch,
  };
}

type View = Awaited<ReturnType<typeof render>>;

async function show(patch: Partial<DailyCardProps> = {}) {
  const all = props(patch);
  const view = await render(<DailyCard {...all} />);
  return { ...all, view };
}

function onlyButtons(view: View, ...present: (typeof BUTTONS)[number][]) {
  for (const id of BUTTONS) {
    if (present.includes(id)) expect(view.getByTestId(id)).toBeTruthy();
    else expect(view.queryByTestId(id)).toBeNull();
  }
}

describe("DailyCard", () => {
  it("loading: date and streak, no button", async () => {
    const { view } = await show({ status: "loading" });
    expect(view.getByText("Tue 22 Dec")).toBeTruthy();
    expect(view.getByTestId("daily-flame-lit")).toBeTruthy();
    expect(view.getByText("5")).toBeTruthy();
    onlyButtons(view);
  });

  it("ready: PLAY", async () => {
    const { view, ...all } = await show({ status: "ready" });
    onlyButtons(view, "daily-play");
    expect(view.getByText("PLAY")).toBeTruthy();
    await fireEvent.press(view.getByTestId("daily-play"));
    expect(all.onPlay).toHaveBeenCalledTimes(1);
    expect(view.getByTestId("daily-summary").props.accessibilityLabel).toBe(
      "Daily puzzle, 22 December. Streak 5 days. Play.",
    );
  });

  it("in progress: pieces left and CONTINUE", async () => {
    const { view, ...all } = await show({ status: "inProgress", piecesLeft: 12 });
    onlyButtons(view, "daily-continue");
    expect(view.getByTestId("daily-date-line")).toHaveTextContent("Tue 22 Dec · 12 pieces left");
    await fireEvent.press(view.getByTestId("daily-continue"));
    expect(all.onContinue).toHaveBeenCalledTimes(1);
  });

  it("done: stars, score, next puzzle time and PRACTICE", async () => {
    const { view, ...all } = await show({
      status: "done",
      todayResult: { score: 2950, stars: 2 },
      nextPuzzleMs: (5 * 60 + 12) * 60_000,
      canPractice: true,
    });
    onlyButtons(view, "daily-practice");
    expect(view.getByTestId("daily-today-result")).toHaveTextContent("★★☆ 2,950");
    expect(view.getByText("Next puzzle in 5 h 12 min")).toBeTruthy();
    await fireEvent.press(view.getByTestId("daily-practice"));
    expect(all.onPractice).toHaveBeenCalledTimes(1);
  });

  it("locked: the internet line, PRACTICE only when a confirmed puzzle exists", async () => {
    const { view } = await show({ status: "locked", canPractice: false });
    expect(view.getByText("Connect to the internet once to confirm today's date.")).toBeTruthy();
    onlyButtons(view);
    await view.rerender(<DailyCard {...props({ status: "locked", canPractice: true })} />);
    onlyButtons(view, "daily-practice");
  });

  it("offer open: the offer line and RESTORE STREAK with the AD mark", async () => {
    const { view, ...all } = await show({
      status: "ready",
      streak: 0,
      offer: { count: 12, endsToday: true },
    });
    expect(
      view.getByText("Your 12-day streak ended. Watch an ad to bring it back. Offer ends today."),
    ).toBeTruthy();
    expect(view.getByText("AD")).toBeTruthy();
    expect(view.getByTestId("daily-flame-unlit")).toBeTruthy();
    onlyButtons(view, "daily-play", "daily-restore");
    await fireEvent.press(view.getByTestId("daily-restore"));
    expect(all.onRestore).toHaveBeenCalledTimes(1);
    await view.rerender(<DailyCard {...props({ offer: { count: 12, endsToday: false } })} />);
    expect(view.getByText(/Offer ends tomorrow\.$/)).toBeTruthy();
  });

  it("after unavailable or error: the no-ad line, restore stays", async () => {
    const { view } = await show({ offer: { count: 3, endsToday: false }, restoreFailed: true });
    expect(view.getByText("No ad is ready. Try again later.")).toBeTruthy();
    expect(view.getByTestId("daily-restore")).toBeTruthy();
  });

  it("week row: seven dots ending today; only finished days are filled", async () => {
    const week = weekDots("2026-12-22", {
      "2026-12-20": { finished: true },
      "2026-12-21": { finished: false },
    });
    expect(week.map((dot) => dot.letter).join("")).toBe("WTFSSMT");
    expect(week.filter((dot) => dot.done).map((dot) => dot.date)).toEqual(["2026-12-20"]);
    expect(week[6]).toEqual(expect.objectContaining({ date: "2026-12-22", today: true }));
    const { view } = await show({ week });
    expect(view.getByTestId("daily-week").children).toHaveLength(7);
  });
});

// Device playtest finding 10 (planner item D7, 2027-01-01): on a slow start the
// card first drew without its button, then grew and pushed PLAY down.
describe("D7: the card holds its button's room while loading", () => {
  it("draws an empty space of the button's height, with nothing to tap", async () => {
    const { view } = await show({ status: "loading" });
    const space = view.getByTestId("daily-action-space");
    const ready = (await show({ status: "ready" })).view.getByTestId("daily-play");
    const heightOf = (node: { props: { style?: unknown } }) =>
      (Array.isArray(node.props.style)
        ? Object.assign({}, ...node.props.style.flat())
        : node.props.style) as { minHeight?: number };
    expect(heightOf(space).minHeight).toBe(heightOf(ready).minHeight);
    onlyButtons(view);
  });
});

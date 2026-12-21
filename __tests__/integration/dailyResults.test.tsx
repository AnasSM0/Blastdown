/* eslint-disable import/first */
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => false,
  }),
  useFocusEffect: () => undefined,
}));

import DailyResultsScreen from "../../app/daily-results";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { defaultDaily } from "../../src/services/storage/schemas";
import {
  makeHarness,
  mountRoute,
  savedDaily,
  type Harness,
  type RouteRefs,
} from "../fixtures/daily/dailyHarness";
import { playOut } from "../fixtures/daily/dailyTestPlayer";

const DATE = "2026-12-22";

async function playToEnd(refs: RouteRefs) {
  const moves = playOut(refs.session!.controller.state, { prefer: "first", powerUps: false }).moves;
  for (const move of moves) {
    await act(async () => {
      refs.session!.controller.place(move.handId, move);
    });
  }
}

/** A finished try in the session, then the results screen. */
async function finishedTry(harness: Harness = makeHarness(), kind: "daily" | "practice" = "daily") {
  const mounted = await mountRoute(harness, DailyResultsScreen);
  if (kind === "practice") {
    await act(async () => {
      await mounted.refs.session!.openDaily();
    });
    await playToEnd(mounted.refs);
    await waitFor(() => expect(mounted.refs.daily!.tryDate).toBeNull());
    await waitFor(() => expect(mounted.refs.daily!.practiceDate).toBe(DATE));
    await act(async () => {
      expect(await mounted.refs.session!.openPractice()).toBe(true);
    });
  } else {
    await act(async () => {
      expect(await mounted.refs.session!.openDaily()).toBe(true);
    });
  }
  await playToEnd(mounted.refs);
  if (kind === "daily") {
    await waitFor(() => expect(mounted.refs.daily!.tryDate).toBeNull());
  }
  await mounted.show();
  await waitFor(() => expect(mounted.view.getByTestId("daily-results-screen")).toBeTruthy());
  return { ...mounted, harness };
}

beforeEach(() => {
  mockReplace.mockClear();
});

describe("The Daily results route", () => {
  it("asks about the reminder once; the answer is kept and the question never returns", async () => {
    const { view, harness } = await finishedTry();
    expect(view.getByText("Remind me tomorrow?")).toBeTruthy();
    await act(async () => {
      await fireEvent.press(view.getByTestId("daily-reminder-no"));
    });
    await waitFor(() => expect(view.queryByText("Remind me tomorrow?")).toBeNull());
    expect(savedDaily(harness.storage).reminder).toBe("off");
    await view.unmount();
    const again = await mountRoute(harness, DailyResultsScreen);
    await act(async () => {
      await again.refs.session!.openPractice();
    });
    await playToEnd(again.refs);
    await again.show();
    expect(again.view.queryByText("Remind me tomorrow?")).toBeNull();
  });

  it("SHARE sends exactly the approved line", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
    const { view, refs } = await finishedTry();
    const state = refs.session!.controller.state;
    await act(async () => {
      await fireEvent.press(view.getByTestId("daily-share"));
    });
    const stars = refs.daily!.results[DATE].stars;
    expect(share).toHaveBeenCalledWith({
      message: `BlastDown Daily, 22 Dec: ${stars} of 3 stars, ${state.score.toLocaleString(
        "en-US",
      )}. Streak 1.`,
    });
    share.mockRestore();
  });

  it("PRACTICE opens a practice try and the game", async () => {
    const { view, refs } = await finishedTry();
    await act(async () => {
      await fireEvent.press(view.getByTestId("daily-results-practice"));
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(refs.session!.loaded).toBe("practice");
  });

  it("HOME goes home", async () => {
    const { view } = await finishedTry();
    await act(async () => {
      await fireEvent.press(view.getByTestId("daily-results-home"));
    });
    expect(mockReplace).toHaveBeenCalledWith("/");
  });

  it("a practice try shows PRACTICE COMPLETE, no streak, and no question", async () => {
    const { view } = await finishedTry(makeHarness(), "practice");
    expect(view.getByText("PRACTICE COMPLETE")).toBeTruthy();
    expect(view.queryByTestId("daily-results-streak")).toBeNull();
    expect(view.queryByText("Remind me tomorrow?")).toBeNull();
  });

  it("reaching a 7-day streak plays the celebration", async () => {
    const harness = makeHarness();
    harness.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({
        ...defaultDaily(),
        reminder: "off",
        streak: {
          count: 6,
          lastFinishedDate: "2026-12-21",
          longest: 6,
          bridgedThrough: null,
          held: null,
        },
      }),
    );
    const { view } = await finishedTry(harness);
    await waitFor(() =>
      expect(view.getByTestId("daily-results-streak").props.children).toBe("7 days"),
    );
    expect(view.getByTestId("praise-text").props.children).toBe("7-DAY STREAK!");
  });

  it("goes home when no finished Daily is in the session", async () => {
    const harness = makeHarness();
    const mounted = await mountRoute(harness, DailyResultsScreen);
    await mounted.show();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
  });
});

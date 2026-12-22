/* eslint-disable import/first */
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { useEffect, type ReactNode } from "react";

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: jest.fn(), navigate: jest.fn() }),
  // Focus once, when the screen mounts, as a freshly opened route does.
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect: useMountEffect } = require("react");
    useMountEffect(() => effect(), [effect]);
  },
}));

import { createMockAdService } from "../../src/services/ads/MockAdService";
import { AdServiceProvider } from "../../src/services/ads/AdServiceProvider";
import { AnalyticsServiceProvider } from "../../src/services/analytics/AnalyticsServiceProvider";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
import { defaultDaily, defaultProfile } from "../../src/services/storage/schemas";
import { DailyProvider } from "../../src/state/DailyProvider";
import {
  GameSessionProvider,
  useGameSession,
  type GameSession,
} from "../../src/state/GameSessionProvider";
import { ProfileProvider } from "../../src/state/ProfileProvider";
import { SettingsProvider } from "../../src/state/SettingsProvider";
import { colors } from "../../src/ui/theme";
import { DEC_22_10H, makeHarness, savedRun, type Harness } from "../fixtures/daily/dailyHarness";

function Probe({ onSession }: { onSession: (session: GameSession) => void }) {
  const session = useGameSession();
  useEffect(() => {
    onSession(session);
  });
  return null;
}

async function renderHome(harness: Harness) {
  harness.storage.seed(
    STORAGE_KEYS.profile,
    JSON.stringify({ ...defaultProfile(DEC_22_10H), tutorialCompleted: true }),
  );
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const HomeScreen = require("../../app/index").default;
  const ref: { session: GameSession | null } = { session: null };
  const tree = (children: ReactNode) => (
    <StorageServiceProvider service={harness.storage}>
      <AnalyticsServiceProvider service={harness.analytics}>
        <SettingsProvider>
          <ProfileProvider now={() => harness.clock.reading.wallMs}>
            <AdServiceProvider service={harness.ads}>
              <DailyProvider clock={harness.clock} reminders={harness.reminders}>
                <GameSessionProvider>{children}</GameSessionProvider>
              </DailyProvider>
            </AdServiceProvider>
          </ProfileProvider>
        </SettingsProvider>
      </AnalyticsServiceProvider>
    </StorageServiceProvider>
  );
  const view = await render(
    tree(
      <>
        <HomeScreen />
        <Probe onSession={(session) => (ref.session = session)} />
      </>,
    ),
  );
  await waitFor(() => expect(ref.session?.hydrated).toBe(true));
  return { view, ref };
}

function background(view: Awaited<ReturnType<typeof render>>, testID: string) {
  return StyleSheet.flatten(view.getByTestId(testID).props.style).backgroundColor;
}

beforeEach(() => {
  mockReplace.mockClear();
  mockPush.mockClear();
});

describe("Home with the Daily card", () => {
  it("pressing PLAY twice starts one Daily try and opens the game once", async () => {
    const harness = makeHarness();
    const { view, ref } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-play")).toBeTruthy());
    await act(async () => {
      await fireEvent.press(view.getByTestId("daily-play"));
      await fireEvent.press(view.getByTestId("daily-play"));
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(harness.analytics.count("daily_start")).toBe(1);
    expect(ref.session?.loaded).toBe("daily");
  });

  it("keeps one amber button: the card's while today can be played", async () => {
    const harness = makeHarness();
    const { view } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-play")).toBeTruthy());
    expect(background(view, "daily-play")).toBe(colors.accent);
    expect(background(view, "play-button")).not.toBe(colors.accent);
  });

  it("NEW GAME while a Daily try is held starts a normal run and leaves the Daily slot", async () => {
    const harness = makeHarness();
    const { view, ref } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-play")).toBeTruthy());
    await act(async () => {
      await ref.session!.openDaily();
    });
    await act(async () => {
      const move = firstFit(ref.session!);
      ref.session!.controller.place(move.handId, move);
    });
    await act(async () => {
      await ref.session!.flushActiveRun();
    });
    const dailySlot = savedRun(harness.storage, "dailyRun");
    expect(dailySlot?.piecesPlaced).toBe(1);

    await act(async () => {
      await fireEvent.press(view.getByTestId("play-button"));
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(ref.session?.loaded).toBe("normal");
    expect(ref.session?.controller.state.daily).toBeUndefined();
    expect(savedRun(harness.storage, "dailyRun")).toEqual(dailySlot);
    expect(harness.analytics.count("run_start")).toBe(1);
  });

  it("NEW GAME over a saved normal run, with a Daily try held, settles the saved run first", async () => {
    const harness = makeHarness();
    const { view, ref } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-play")).toBeTruthy());
    await act(async () => {
      ref.session!.startNewRun();
    });
    await act(async () => {
      const move = firstFit(ref.session!);
      ref.session!.controller.place(move.handId, move);
    });
    await act(async () => {
      await ref.session!.flushActiveRun();
    });
    await act(async () => {
      await ref.session!.openDaily();
    });
    await waitFor(() => expect(view.getByTestId("play-button")).toBeTruthy());
    await act(async () => {
      await fireEvent.press(view.getByTestId("play-button"));
    });
    await act(async () => {
      await fireEvent.press(view.getByTestId("new-game-confirm-button"));
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(harness.analytics.count("run_end")).toBe(1);
    expect(ref.session?.loaded).toBe("normal");
    expect(ref.session?.controller.state.piecesPlaced).toBe(0);
  });

  it("the restore button shows the streak restore ad", async () => {
    const ads = createMockAdService({ rewarded: { rewarded_streak_restore: "earned" } });
    const harness = makeHarness({ ads });
    harness.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({
        ...defaultDaily(),
        results: { "2026-12-20": { score: 2000, stars: 0, finished: true, allPlaced: true } },
        streak: {
          count: 4,
          lastFinishedDate: "2026-12-20",
          longest: 4,
          bridgedThrough: null,
          held: null,
        },
      }),
    );
    const { view } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-restore")).toBeTruthy());
    expect(
      view.getByText("Your 4-day streak ended. Watch an ad to bring it back. Offer ends tomorrow."),
    ).toBeTruthy();
    await act(async () => {
      await fireEvent.press(view.getByTestId("daily-restore"));
    });
    await waitFor(() => expect(ads.shown).toEqual(["rewarded_streak_restore"]));
    await waitFor(() => expect(view.queryByTestId("daily-restore")).toBeNull());
  });

  it("the week row fills finished days only, and refreshes when Home is shown", async () => {
    const harness = makeHarness();
    const read = jest.spyOn(harness.clock, "read");
    harness.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({
        ...defaultDaily(),
        results: {
          "2026-12-19": { score: 2000, stars: 0, finished: true, allPlaced: true },
          "2026-12-21": { score: 900, stars: 0, finished: false, allPlaced: false },
        },
      }),
    );
    const { view } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-week")).toBeTruthy());
    expect(view.getByTestId("daily-dot-2026-12-19").props.children).toBeTruthy();
    expect(view.getByTestId("daily-dot-2026-12-21").props.children).toBeFalsy();
    // Launch refresh plus the focus refresh.
    expect(read.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});

// Review finding 8: left on Home across midnight, the card stayed on the old
// date, and PLAY would have opened yesterday's puzzle.
describe("Home left open across midnight", () => {
  it("refreshes the Daily when the local date turns", async () => {
    const realSetInterval = global.setInterval;
    const minuteTicks: (() => void)[] = [];
    const setIntervalSpy = jest.spyOn(global, "setInterval").mockImplementation(((
      handler: () => void,
      ms?: number,
    ) => {
      if (ms === 60_000) {
        minuteTicks.push(handler);
        return 0 as unknown as ReturnType<typeof setInterval>;
      }
      return realSetInterval(handler, ms);
    }) as typeof setInterval);
    const local = (hour: number, minute: number) => new Date(2026, 11, 22, hour, minute).getTime();
    const nowSpy = jest.spyOn(Date, "now").mockReturnValue(local(23, 59));
    try {
      const harness = makeHarness();
      const read = jest.spyOn(harness.clock, "read");
      const { view } = await renderHome(harness);
      await waitFor(() => expect(view.getByTestId("daily-week")).toBeTruthy());
      expect(minuteTicks.length).toBeGreaterThan(0);
      const before = read.mock.calls.length;
      // Same day: no refresh.
      nowSpy.mockReturnValue(local(23, 59) + 30_000);
      await act(async () => minuteTicks.forEach((tick) => tick()));
      expect(read.mock.calls.length).toBe(before);
      // Past midnight: one refresh.
      nowSpy.mockReturnValue(local(23, 59) + 90_000);
      await act(async () => minuteTicks.forEach((tick) => tick()));
      await waitFor(() => expect(read.mock.calls.length).toBe(before + 1));
    } finally {
      setIntervalSpy.mockRestore();
      nowSpy.mockRestore();
    }
  });
});

function firstFit(session: GameSession) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { legalMoves } = require("../fixtures/daily/dailyTestPlayer");
  return legalMoves(session.controller.state)[0] as { handId: string; row: number; column: number };
}

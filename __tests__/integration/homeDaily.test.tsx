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
import { AudioServiceProvider } from "../../src/services/audio";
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
import {
  DEC_22_10H,
  HOUR,
  fakeClock,
  makeHarness,
  savedRun,
  type Harness,
} from "../fixtures/daily/dailyHarness";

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
              <AudioServiceProvider>
                <DailyProvider clock={harness.clock} reminders={harness.reminders}>
                  <GameSessionProvider>{children}</GameSessionProvider>
                </DailyProvider>
              </AudioServiceProvider>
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

/** Capture Home's once-a-minute timer so a test can fire it by hand. */
function captureMinuteTicks() {
  const realSetInterval = global.setInterval;
  const realClearInterval = global.clearInterval;
  const ticks = new Map<number, () => void>();
  let nextId = 9_000;
  const setSpy = jest.spyOn(global, "setInterval").mockImplementation(((
    handler: () => void,
    ms?: number,
  ) => {
    if (ms === 60_000) {
      nextId += 1;
      ticks.set(nextId, handler);
      return nextId as unknown as ReturnType<typeof setInterval>;
    }
    return realSetInterval(handler, ms);
  }) as typeof setInterval);
  const clearSpy = jest.spyOn(global, "clearInterval").mockImplementation(((
    id?: ReturnType<typeof setInterval>,
  ) => {
    if (typeof id === "number" && ticks.has(id)) {
      ticks.delete(id);
      return;
    }
    realClearInterval(id);
  }) as typeof clearInterval);
  return {
    ticks,
    async tick() {
      await act(async () => [...ticks.values()].forEach((handler) => handler()));
    },
    restore() {
      setSpy.mockRestore();
      clearSpy.mockRestore();
    },
  };
}

/** A local time on 2026-12-`day` as the phone's own clock reads it. */
function local(day: number, hour: number, minute: number, second = 0) {
  return new Date(2026, 11, day, hour, minute, second).getTime();
}

// Review findings 8 and 13: Home left open must keep asking for the date
// until the guard has given it, and a locked card must unlock by itself.
describe("Home left open", () => {
  let minute: ReturnType<typeof captureMinuteTicks>;
  let nowSpy: jest.SpyInstance<number, []>;
  beforeEach(() => {
    minute = captureMinuteTicks();
    nowSpy = jest.spyOn(Date, "now");
  });
  afterEach(() => {
    minute.restore();
    nowSpy.mockRestore();
  });

  it("refreshes the Daily when the local date turns, not before", async () => {
    nowSpy.mockReturnValue(local(22, 23, 59));
    const harness = makeHarness();
    const read = jest.spyOn(harness.clock, "read");
    const { view } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-week")).toBeTruthy());
    expect(minute.ticks.size).toBeGreaterThan(0);
    const before = read.mock.calls.length;
    // The guard says 22 Dec and so does the phone: no refresh.
    nowSpy.mockReturnValue(local(22, 23, 59, 30));
    await minute.tick();
    expect(read.mock.calls.length).toBe(before);
    nowSpy.mockReturnValue(local(23, 0, 0, 30));
    await minute.tick();
    await waitFor(() => expect(read.mock.calls.length).toBe(before + 1));
  });

  it("a phone a minute ahead of the trusted time turns the card over on a later tick", async () => {
    // Trusted time (the guard's clock) 22 Dec 23:59:00; the phone's own clock
    // reads 23 Dec 00:00:30.
    nowSpy.mockReturnValue(local(23, 0, 0, 30));
    const harness = makeHarness({
      clock: fakeClock({ wallMs: Date.UTC(2026, 11, 22, 23, 59), uptimeMs: HOUR }),
    });
    const { view } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-date-line")).toHaveTextContent(/22 Dec/));
    // First tick: the guard still says 22 Dec.
    await minute.tick();
    await waitFor(() => expect(view.getByTestId("daily-date-line")).toHaveTextContent(/22 Dec/));
    // A minute and a half later the counted time has passed midnight.
    harness.clock.reading = {
      ...harness.clock.reading,
      wallMs: Date.UTC(2026, 11, 23, 0, 0, 30),
      uptimeMs: HOUR + 90_000,
    };
    nowSpy.mockReturnValue(local(23, 0, 2));
    await minute.tick();
    await waitFor(() => expect(view.getByTestId("daily-date-line")).toHaveTextContent(/23 Dec/));
  });

  it("a locked card unlocks on a later tick once internet time arrives, with no focus change", async () => {
    nowSpy.mockReturnValue(local(25, 10, 0));
    // A new switch-on with the clock three days past the last date used.
    const harness = makeHarness({
      clock: fakeClock({ wallMs: Date.UTC(2026, 11, 25, 10), uptimeMs: HOUR, bootCount: 2 }),
    });
    harness.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({ ...defaultDaily(), guard: { latestDate: "2026-12-22", anchor: null } }),
    );
    const { view } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-locked")).toBeTruthy());
    await minute.tick();
    expect(view.getByTestId("daily-locked")).toBeTruthy();
    harness.clock.reading = { ...harness.clock.reading, netMs: Date.UTC(2026, 11, 23, 10) };
    await minute.tick();
    await waitFor(() => expect(view.queryByTestId("daily-locked")).toBeNull());
    expect(view.getByTestId("daily-date-line")).toHaveTextContent(/23 Dec/);
  });

  it("never has two refreshes in flight from the timer", async () => {
    nowSpy.mockReturnValue(local(25, 10, 0));
    const harness = makeHarness({
      clock: fakeClock({ wallMs: Date.UTC(2026, 11, 25, 10), uptimeMs: HOUR, bootCount: 2 }),
    });
    harness.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({ ...defaultDaily(), guard: { latestDate: "2026-12-22", anchor: null } }),
    );
    const { view } = await renderHome(harness);
    await waitFor(() => expect(view.getByTestId("daily-locked")).toBeTruthy());
    let release: (() => void) | null = null;
    const read = jest.spyOn(harness.clock, "read").mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve(harness.clock.reading);
        }),
    );
    await minute.tick();
    await minute.tick();
    await minute.tick();
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => release?.());
  });

  it("clears its timer when Home goes away", async () => {
    nowSpy.mockReturnValue(local(22, 12, 0));
    const { view } = await renderHome(makeHarness());
    await waitFor(() => expect(view.getByTestId("daily-week")).toBeTruthy());
    expect(minute.ticks.size).toBeGreaterThan(0);
    await view.unmount();
    expect(minute.ticks.size).toBe(0);
  });
});

function firstFit(session: GameSession) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { legalMoves } = require("../fixtures/daily/dailyTestPlayer");
  return legalMoves(session.controller.state)[0] as { handId: string; row: number; column: number };
}

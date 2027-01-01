/* eslint-disable import/first */
/**
 * Owner decision of 2027-01-01, "Count restarted runs": a normal run the
 * player gives up (Pause then Restart, or NEW GAME on Home over a saved run)
 * after at least one minute of play counts as a finished run for the pace of
 * advertisements between runs. When one is due it shows after the player has
 * confirmed and before the new run starts, through the same leave path as
 * PLAY AGAIN, and never while a run is being played.
 */
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { BackHandler } from "react-native";

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: mockPush,
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: () => {},
}));

import GameScreen from "../../app/game";
import HomeScreen from "../../app/index";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { STORAGE_KEYS } from "../../src/services/storage";
import { defaultProfile, type PersistedProfile } from "../../src/services/storage/schemas";
import { envelope, makeHarness, mountRoute } from "../fixtures/daily/dailyHarness";
import { SCREEN_NOW, mountApp } from "../fixtures/screenHarness";

type Handler = () => boolean | null | undefined;
let handlers: Handler[] = [];
let backSpy: jest.SpyInstance;

beforeEach(() => {
  mockReplace.mockClear();
  mockPush.mockClear();
  handlers = [];
  backSpy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
    const entry = handler as Handler;
    handlers.push(entry);
    return {
      remove: jest.fn(() => {
        handlers = handlers.filter((item) => item !== entry);
      }),
    };
  });
});
afterEach(() => backSpy.mockRestore());

/** Android Back: the newest handler first, until one takes it. Returns
 *  whether the app kept it (false: Android leaves the app). */
function pressBack(): boolean {
  for (const handler of [...handlers].reverse()) {
    if (handler()) return true;
  }
  return false;
}

/** Stand-in advertisements whose advertisement between runs stays on screen
 *  until `close` is called. */
function heldAds() {
  const base = createMockAdService();
  let close: () => void = () => {};
  let shows = 0;
  const ads: AdService = {
    ...base,
    showInterstitial: (options) =>
      new Promise((resolve) => {
        shows += 1;
        options?.onOpened?.();
        close = () => resolve("shown");
      }),
  };
  return { ads, shows: () => shows, close: () => close() };
}

const STARTED = SCREEN_NOW - 10 * 60_000;

/** A normal run in progress, played `ms` from its start to its last move. */
function playedRun(ms: number): GameState {
  return {
    ...createInitialGameState("given-up-run", STARTED),
    piecesPlaced: 6,
    turn: 6,
    score: 240,
    lastUpdatedAt: STARTED + ms,
  };
}

/** One advertisement between runs is due once one more run is counted. */
const SECOND_COUNTED: Partial<PersistedProfile> = {
  finishedRuns: 1,
  nextAdAtRun: 2,
  lastFullScreenAdAt: 0,
};

async function restartFromPause(view: Awaited<ReturnType<typeof mountApp>>["view"]) {
  await fireEvent.press(view.getByTestId("pause-button"));
  await fireEvent.press(await view.findByTestId("pause-restart-button"));
  await fireEvent.press(await view.findByTestId("restart-confirm-button"));
}

describe("Pause then Restart gives the run up", () => {
  it("after a minute's play, as the second counted run, shows the advertisement before the new run", async () => {
    const held = heldAds();
    const app = await mountApp({ ads: held.ads, profile: SECOND_COUNTED, run: playedRun(60_000) });
    await app.show(<GameScreen />);

    await restartFromPause(app.view);

    await waitFor(() => expect(held.shows()).toBe(1));
    // The given-up run is still the one behind the advertisement.
    expect(app.p().session.controller.state.startedAt).toBe(STARTED);

    await act(async () => held.close());

    await waitFor(() => expect(app.p().session.controller.state.startedAt).not.toBe(STARTED));
    expect(app.p().session.controller.state.status).toBe("playing");
    await waitFor(() =>
      expect(app.savedProfile()).toMatchObject({ finishedRuns: 2, nextAdAtRun: 4, totalRuns: 4 }),
    );
    expect(app.analytics.byName("between_runs_ad")).toHaveLength(1);
    expect(app.analytics.byName("run_end")).toHaveLength(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("under a minute's play counts for nothing and starts the new run at once", async () => {
    const held = heldAds();
    const app = await mountApp({ ads: held.ads, profile: SECOND_COUNTED, run: playedRun(59_999) });
    await app.show(<GameScreen />);

    await restartFromPause(app.view);

    await waitFor(() => expect(app.p().session.controller.state.startedAt).not.toBe(STARTED));
    expect(held.shows()).toBe(0);
    await waitFor(() => expect(app.savedProfile().totalRuns).toBe(4));
    expect(app.savedProfile()).toMatchObject({ finishedRuns: 1, nextAdAtRun: 2 });
  });

  it("as the player's first counted run shows none", async () => {
    const held = heldAds();
    const app = await mountApp({
      ads: held.ads,
      profile: { finishedRuns: 0, nextAdAtRun: 2, lastFullScreenAdAt: 0 },
      run: playedRun(120_000),
    });
    await app.show(<GameScreen />);

    await restartFromPause(app.view);

    await waitFor(() => expect(app.p().session.controller.state.startedAt).not.toBe(STARTED));
    expect(held.shows()).toBe(0);
    await waitFor(() => expect(app.savedProfile()).toMatchObject({ finishedRuns: 1 }));
  });

  it("within two minutes of the previous advertisement shows none, and one stays due", async () => {
    const held = heldAds();
    const app = await mountApp({
      ads: held.ads,
      profile: { ...SECOND_COUNTED, lastFullScreenAdAt: Date.now() },
      run: playedRun(120_000),
    });
    await app.show(<GameScreen />);

    await restartFromPause(app.view);

    await waitFor(() => expect(app.p().session.controller.state.startedAt).not.toBe(STARTED));
    expect(held.shows()).toBe(0);
    await waitFor(() => expect(app.savedProfile()).toMatchObject({ finishedRuns: 2 }));
    expect(app.savedProfile().nextAdAtRun).toBe(2);
  });

  it("while the advertisement is up, nothing reaches the given-up run, and the new run plays normally", async () => {
    const held = heldAds();
    const app = await mountApp({ ads: held.ads, profile: SECOND_COUNTED, run: playedRun(60_000) });
    await app.show(<GameScreen />);

    await restartFromPause(app.view);
    await waitFor(() => expect(held.shows()).toBe(1));

    // No pause menu over the board, and Back neither pauses nor leaves.
    expect(app.view.queryByTestId("pause-overlay")).toBeNull();
    await fireEvent.press(app.view.getByTestId("pause-button"));
    expect(app.view.queryByTestId("pause-overlay")).toBeNull();
    expect(pressBack()).toBe(true);
    expect(app.view.queryByTestId("pause-overlay")).toBeNull();
    expect(app.view.queryByTestId("restart-confirm")).toBeNull();

    await act(async () => held.close());
    await waitFor(() => expect(app.p().session.controller.state.startedAt).not.toBe(STARTED));

    await fireEvent.press(app.view.getByTestId("pause-button"));
    expect(await app.view.findByTestId("pause-overlay")).toBeTruthy();
  });

  it("the game dying during the advertisement leaves no run to continue, counted once", async () => {
    const held = heldAds();
    const app = await mountApp({ ads: held.ads, profile: SECOND_COUNTED, run: playedRun(60_000) });
    await app.show(<GameScreen />);

    await restartFromPause(app.view);
    await waitFor(() => expect(held.shows()).toBe(1));
    await waitFor(() => expect(app.storage.store.has(STORAGE_KEYS.activeRun)).toBe(false));

    // A fresh launch on what was saved.
    const again = await mountApp({ storage: app.storage });
    expect(again.p().session.canContinue).toBe(false);
    expect(again.savedProfile()).toMatchObject({ finishedRuns: 2, totalRuns: 4 });
  });

  it("Pause then Home keeps the run and counts nothing", async () => {
    const held = heldAds();
    const app = await mountApp({ ads: held.ads, profile: SECOND_COUNTED, run: playedRun(120_000) });
    await app.show(<GameScreen />);

    await fireEvent.press(app.view.getByTestId("pause-button"));
    await fireEvent.press(await app.view.findByTestId("pause-home-button"));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
    expect(held.shows()).toBe(0);
    expect(app.savedProfile()).toMatchObject({ finishedRuns: 1, totalRuns: 3 });
    expect(app.storage.store.has(STORAGE_KEYS.activeRun)).toBe(true);
  });
});

describe("NEW GAME on Home over a saved run gives it up", () => {
  async function confirmNewGame(view: Awaited<ReturnType<typeof mountApp>>["view"]) {
    await fireEvent.press(view.getByTestId("play-button"));
    await fireEvent.press(await view.findByTestId("new-game-confirm-button"));
  }

  it("after a minute's play, as the second counted run, shows the advertisement before the game opens", async () => {
    const held = heldAds();
    const app = await mountApp({ ads: held.ads, profile: SECOND_COUNTED, run: playedRun(60_000) });
    await app.show(<HomeScreen />);

    await confirmNewGame(app.view);

    await waitFor(() => expect(held.shows()).toBe(1));
    expect(mockReplace).not.toHaveBeenCalled();
    // Home is not left while it is up: no link opens, and Back is kept.
    await fireEvent.press(app.view.getByTestId("settings-button"));
    await fireEvent.press(app.view.getByTestId("home-progress"));
    expect(mockPush).not.toHaveBeenCalled();
    expect(pressBack()).toBe(true);

    await act(async () => held.close());

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(app.p().session.controller.state.startedAt).not.toBe(STARTED);
    expect(app.p().session.controller.state.piecesPlaced).toBe(0);
    await waitFor(() =>
      expect(app.savedProfile()).toMatchObject({ finishedRuns: 2, nextAdAtRun: 4, totalRuns: 4 }),
    );
    expect(app.analytics.byName("run_end")).toHaveLength(1);
  });

  it("under a minute's play counts for nothing and opens the game at once", async () => {
    const held = heldAds();
    const app = await mountApp({ ads: held.ads, profile: SECOND_COUNTED, run: playedRun(30_000) });
    await app.show(<HomeScreen />);

    await confirmNewGame(app.view);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(held.shows()).toBe(0);
    await waitFor(() => expect(app.savedProfile().totalRuns).toBe(4));
    expect(app.savedProfile()).toMatchObject({ finishedRuns: 1, nextAdAtRun: 2 });
  });
});

describe("NEW GAME on Home while a Daily try is held", () => {
  it("gives up the saved normal run once it is back, with the advertisement before the game opens", async () => {
    const held = heldAds();
    const h = makeHarness({ ads: held.ads });
    const start = h.clock.reading.wallMs - 10 * 60_000;
    h.storage.seed(
      STORAGE_KEYS.activeRun,
      envelope({
        ...createInitialGameState("given-up-under-daily", start),
        piecesPlaced: 6,
        turn: 6,
        lastUpdatedAt: start + 90_000,
      }),
    );
    h.storage.seed(
      STORAGE_KEYS.profile,
      JSON.stringify({
        ...defaultProfile(h.clock.reading.wallMs),
        tutorialCompleted: true,
        totalRuns: 3,
        ...SECOND_COUNTED,
      }),
    );
    const route = await mountRoute(h, HomeScreen, { tutorialDone: false });
    await act(async () => {
      await route.refs.session?.openDaily();
    });
    expect(route.refs.session?.loaded).toBe("daily");
    await route.show();

    await fireEvent.press(route.view.getByTestId("play-button"));
    await fireEvent.press(await route.view.findByTestId("new-game-confirm-button"));

    await waitFor(() => expect(held.shows()).toBe(1));
    expect(mockReplace).not.toHaveBeenCalled();
    await act(async () => held.close());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(route.refs.session?.loaded).toBe("normal");
    expect(route.refs.session?.controller.state.piecesPlaced).toBe(0);
    const saved = JSON.parse(h.storage.store.get(STORAGE_KEYS.profile) ?? "{}") as PersistedProfile;
    expect(saved).toMatchObject({ finishedRuns: 2, nextAdAtRun: 4, totalRuns: 4 });
  });
});

/* eslint-disable import/first */
/**
 * Retest leftover R1 (2027-01-01). The first RESTORE STREAK tap after opening
 * the app said "No ad is ready" in 5 of 7 tries: nothing had loaded before the
 * tap, and starting the advertisement system and loading one took about as
 * long as the tap's 6-second wait. A reward advertisement now loads as soon as
 * the button that costs one can be seen, so the tap finds it ready. A preload
 * never shows the consent form (the adapter's own tests hold that).
 */
import { act, fireEvent } from "@testing-library/react-native";

jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: jest.fn(),
    push: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect: useMountEffect } = require("react");
    useMountEffect(() => effect(), [effect]);
  },
}));

import GameScreen from "../../app/game";
import HomeScreen from "../../app/index";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type {
  AdService,
  RewardedPlacement,
  RewardedResult,
  RewardedShowOptions,
} from "../../src/services/ads/types";
import { STORAGE_KEYS } from "../../src/services/storage";
import { defaultDaily } from "../../src/services/storage/schemas";
import { endedRunWithFuses } from "../fixtures/continueBoards";
import { fakeClock, makeHarness, mountRoute } from "../fixtures/daily/dailyHarness";
import { SCREEN_NOW, mountApp } from "../fixtures/screenHarness";

/** A service that records every reward preload; shows wait for the test. */
function recordingAds() {
  const preloads: RewardedPlacement[] = [];
  const shows: {
    placement: RewardedPlacement;
    options: RewardedShowOptions;
    close: (result: RewardedResult) => void;
  }[] = [];
  const ads: AdService = {
    ...createMockAdService(),
    async preloadRewarded(placement) {
      preloads.push(placement);
    },
    showRewarded: (placement, options = {}) =>
      new Promise<RewardedResult>((resolve) => {
        shows.push({ placement, options, close: resolve });
      }),
  };
  return { ads, preloads, shows };
}

const T = Date.UTC(2026, 11, 30, 10);
function homeWithRestoreOffer(ads: AdService, offer = true) {
  const h = makeHarness({ ads, clock: fakeClock({ wallMs: T, netMs: T }) });
  h.storage.seed(
    STORAGE_KEYS.daily,
    JSON.stringify({
      ...defaultDaily(),
      results: { "2026-12-28": { score: 1, stars: 1, finished: true, allPlaced: true } },
      streak: {
        count: 6,
        // Played yesterday: nothing to restore.
        lastFinishedDate: offer ? "2026-12-28" : "2026-12-29",
        longest: 6,
        bridgedThrough: null,
        held: null,
      },
      guard: { latestDate: offer ? "2026-12-28" : "2026-12-29", anchor: null },
    }),
  );
  return h;
}

/** A normal run with a lit fuse and a move to take back. */
function fusedRun(overrides: Partial<GameState> = {}): GameState {
  const base = createInitialGameState("reward-preloads", SCREEN_NOW);
  const grid = base.grid.map((row) => [...row]);
  grid[0][0] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
  const state: GameState = {
    ...base,
    turn: 2,
    piecesPlaced: 2,
    grid,
    activeTimers: {
      a: {
        id: "a",
        shapeId: "single",
        remainingTurns: 3,
        placedOnTurn: 1,
        colorId: "cyan",
        core: { row: 0, column: 0 },
      },
    },
    ...overrides,
  };
  return { ...state, undo: { ...state, undo: null, turn: 1, piecesPlaced: 1 } };
}

async function gameWith(state: GameState) {
  const recorded = recordingAds();
  const app = await mountApp({ ads: recorded.ads });
  await act(async () => {
    app.p().session.startNewRun();
  });
  await act(async () => {
    app.p().session.controller.hydrate(state);
  });
  await app.show(<GameScreen />);
  return { app, ...recorded };
}

describe("R1: RESTORE STREAK's advertisement loads before the tap", () => {
  it("Home loads it as soon as it offers the restore", async () => {
    const recorded = recordingAds();
    const route = await mountRoute(homeWithRestoreOffer(recorded.ads), HomeScreen);
    await route.show();
    await route.view.findByTestId("daily-restore");

    expect(recorded.preloads).toEqual(["rewarded_streak_restore"]);
    expect(recorded.shows).toHaveLength(0);
    await route.view.unmount();
  });

  it("Home loads nothing for it when there is no streak to restore", async () => {
    const recorded = recordingAds();
    const route = await mountRoute(homeWithRestoreOffer(recorded.ads, false), HomeScreen);
    await route.show();
    await act(async () => {});

    expect(route.view.queryByTestId("daily-restore")).toBeNull();
    expect(recorded.preloads).not.toContain("rewarded_streak_restore");
    await route.view.unmount();
  });

  it("one closed early used the advertisement up: the next is loaded for the offer still there", async () => {
    const recorded = recordingAds();
    const route = await mountRoute(homeWithRestoreOffer(recorded.ads), HomeScreen);
    await route.show();
    await fireEvent.press(await route.view.findByTestId("daily-restore"));
    await act(async () => {});
    await act(async () => {
      recorded.shows[0].close("closed");
    });

    expect(route.view.getByTestId("daily-restore")).toBeTruthy();
    expect(recorded.preloads).toEqual(["rewarded_streak_restore", "rewarded_streak_restore"]);
    await route.view.unmount();
  });

  it("a tap that found none loads no further from the offer", async () => {
    const recorded = recordingAds();
    const route = await mountRoute(homeWithRestoreOffer(recorded.ads), HomeScreen);
    await route.show();
    await fireEvent.press(await route.view.findByTestId("daily-restore"));
    await act(async () => {});
    await act(async () => {
      recorded.shows[0].close("error");
    });

    expect(recorded.preloads).toEqual(["rewarded_streak_restore"]);
    await route.view.unmount();
  });
});

describe("R1: Freeze, Defuse and Undo load theirs once the next use costs one", () => {
  it("loads all three once each free use is spent and uses are left", async () => {
    const { app, preloads } = await gameWith(
      fusedRun({ rewardedFreezeUses: 1, rewardedDefuseUses: 1, undoUses: 1 }),
    );

    expect([...preloads].sort()).toEqual(["rewarded_defuse", "rewarded_freeze", "rewarded_undo"]);
    await app.view.unmount();
  });

  it("loads none while each next use is free", async () => {
    const { app, preloads } = await gameWith(fusedRun());

    expect(preloads).toEqual([]);
    await app.view.unmount();
  });

  it("loads none once every use of the run is spent", async () => {
    const { app, preloads } = await gameWith(
      fusedRun({ rewardedFreezeUses: 3, rewardedDefuseUses: 2, undoUses: 3 }),
    );

    expect(preloads).toEqual([]);
    await app.view.unmount();
  });

  it("loads the next paid Undo again after one was used", async () => {
    const { app, preloads, shows } = await gameWith(fusedRun({ undoUses: 1 }));
    expect(preloads).toEqual(["rewarded_undo"]);

    await fireEvent.press(app.view.getByTestId("undo-button"));
    await act(async () => {});
    await act(async () => {
      shows[0].options.onEarned?.();
      shows[0].close("earned");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(app.p().session.controller.state.undoUses).toBe(2);
    expect(preloads).toEqual(["rewarded_undo", "rewarded_undo"]);
    await app.view.unmount();
  });
});

describe("R1: CONTINUE's advertisement loads as the run ends", () => {
  it("is asked for when the run ends, before the panel rises", async () => {
    const { app, preloads } = await gameWith(endedRunWithFuses());

    // The panel rises after the ending beat; the load has already begun.
    expect(app.view.queryByTestId("run-end-continue")).toBeNull();
    expect(preloads).toContain("rewarded_continue");
    await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 });
    expect(preloads.filter((placement) => placement === "rewarded_continue")).toHaveLength(1);
    await app.view.unmount();
  });

  it("one closed early is followed by the next load; one that never came is not", async () => {
    const { app, preloads, shows } = await gameWith(endedRunWithFuses());
    await fireEvent.press(await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 }));
    await act(async () => {});
    await act(async () => {
      shows[0].close("closed");
    });
    expect(preloads.filter((placement) => placement === "rewarded_continue")).toHaveLength(2);

    await fireEvent.press(app.view.getByTestId("run-end-continue"));
    await act(async () => {});
    await act(async () => {
      shows[1].close("error");
    });
    expect(preloads.filter((placement) => placement === "rewarded_continue")).toHaveLength(2);
    await app.view.unmount();
  });
});

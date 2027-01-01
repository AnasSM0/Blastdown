/* eslint-disable import/first */
/**
 * Device playtest findings 2 and 7 (planner items D2 and D3, 2027-01-01).
 * D2: RESTORE STREAK then PLAY opened the game under the advertisement and the
 * earned reward was dropped because the asking screen had gone. D3: the app
 * dying after "Reward granted" but before the advertisement closed lost the
 * reward. A reward is now applied, and saved, at the earned event by the
 * state that owns it, exactly once; and the asking screen cannot be left while
 * its request is out.
 */
import { act, fireEvent } from "@testing-library/react-native";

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
import {
  fakeClock,
  makeHarness,
  mountRoute,
  savedDaily,
  savedRun,
} from "../fixtures/daily/dailyHarness";
import { SCREEN_NOW, mountApp } from "../fixtures/screenHarness";

/** Advertisements the test finishes by hand: `earn` fires Google's earned
 *  event; `close` ends the show with a result. */
function manualAds() {
  const shows: {
    placement: RewardedPlacement;
    options: RewardedShowOptions;
    close: (result: RewardedResult) => void;
  }[] = [];
  const ads: AdService = {
    ...createMockAdService(),
    showRewarded: (placement, options = {}) =>
      new Promise<RewardedResult>((resolve) => {
        shows.push({ placement, options, close: resolve });
      }),
  };
  return {
    ads,
    shows,
    earn: (index = shows.length - 1) => shows[index].options.onEarned?.(),
    close: (result: RewardedResult, index = shows.length - 1) => shows[index].close(result),
  };
}

function withUndo(overrides: Partial<GameState> = {}): GameState {
  const base = createInitialGameState("rewards-kept", SCREEN_NOW);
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

beforeEach(() => {
  mockReplace.mockClear();
  mockPush.mockClear();
});

describe("D3: the reward is applied and saved at the earned event", () => {
  it("CONTINUE: the app dying before the close keeps the continued run", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 }));
    await act(async () => {});
    await act(async () => {
      manual.earn();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    // The app dies here: the advertisement never reports closing.
    const saved = savedRun(app.storage, "activeRun");
    expect(saved?.reviveUsed).toBe(true);
    expect(saved?.status).toBe("playing");
    await app.view.unmount();

    const again = await mountApp({ storage: app.storage });
    expect(again.p().session.canContinue).toBe(true);
    expect(again.p().session.controller.state.reviveUsed).toBe(true);
    await again.view.unmount();
  });

  it("paid Undo: the app dying before the close keeps the undo, spent once", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(withUndo({ undoUses: 1 }));
    });
    await app.show(<GameScreen />);
    await fireEvent.press(app.view.getByTestId("undo-button"));
    await act(async () => {});
    expect(manual.shows.map((show) => show.placement)).toEqual(["rewarded_undo"]);
    await act(async () => {
      manual.earn();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const saved = savedRun(app.storage, "activeRun");
    expect(saved?.undoUses).toBe(2);
    expect(saved?.turn).toBe(1);
    await app.view.unmount();
  });

  it("the earned event and then the close grant once", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(withUndo({ undoUses: 1 }));
    });
    await app.show(<GameScreen />);
    await fireEvent.press(app.view.getByTestId("undo-button"));
    await act(async () => {});
    await act(async () => {
      manual.earn();
      manual.earn();
      manual.close("earned");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(app.p().session.controller.state.undoUses).toBe(2);
    expect(app.p().session.controller.state.turn).toBe(1);
    await app.view.unmount();
  });

  it("a result of earned without the event still grants once", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(withUndo({ undoUses: 1 }));
    });
    await app.show(<GameScreen />);
    await fireEvent.press(app.view.getByTestId("undo-button"));
    await act(async () => {});
    await act(async () => {
      manual.close("earned");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(app.p().session.controller.state.undoUses).toBe(2);
    await app.view.unmount();
  });
});

const T = Date.UTC(2026, 11, 30, 10);
function withRestoreOffer() {
  const manual = manualAds();
  const h = makeHarness({ ads: manual.ads, clock: fakeClock({ wallMs: T, netMs: T }) });
  h.storage.seed(
    STORAGE_KEYS.daily,
    JSON.stringify({
      ...defaultDaily(),
      results: { "2026-12-28": { score: 1, stars: 1, finished: true, allPlaced: true } },
      streak: {
        count: 6,
        lastFinishedDate: "2026-12-28",
        longest: 6,
        bridgedThrough: null,
        held: null,
      },
      guard: { latestDate: "2026-12-28", anchor: null },
    }),
  );
  return { manual, h };
}

describe("D2: RESTORE STREAK, then another button", () => {
  it("Home ignores PLAY while the restore's advertisement is being asked for", async () => {
    const { manual, h } = withRestoreOffer();
    const route = await mountRoute(h, HomeScreen);
    await route.show();
    await fireEvent.press(await route.view.findByTestId("daily-restore"));
    await act(async () => {});
    expect(manual.shows.map((show) => show.placement)).toEqual(["rewarded_streak_restore"]);
    await fireEvent.press(route.view.getByTestId("play-button"));
    await fireEvent.press(route.view.getByTestId("how-to-play-button"));
    expect(mockReplace).not.toHaveBeenCalledWith("/game");
    expect(mockPush).not.toHaveBeenCalled();
    await act(async () => {
      manual.earn();
      manual.close("earned");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(route.refs.daily?.streak.current).toBe(6);
    await route.view.unmount();
  });

  it("an earned restore is kept even when Home has gone", async () => {
    const { manual, h } = withRestoreOffer();
    const route = await mountRoute(h, HomeScreen);
    await route.show();
    await fireEvent.press(await route.view.findByTestId("daily-restore"));
    await act(async () => {});
    await route.hide();
    await act(async () => {
      manual.earn();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(savedDaily(h.storage).streak.count).toBe(6);
    expect(route.refs.daily?.streak.current).toBe(6);
    await route.view.unmount();
  });
});

describe("D1: CONTINUE when no advertisement comes", () => {
  it("shows it is loading, then says no advertisement is ready and offers to try again", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 }));
    await act(async () => {});
    expect(app.view.getByTestId("run-end-continue-loading")).toBeTruthy();

    // The adapter gives up after its short wait.
    await act(async () => {
      manual.close("error");
    });
    expect(app.view.getByTestId("run-end-no-ad")).toBeTruthy();
    await fireEvent.press(app.view.getByTestId("run-end-try-again"));
    await act(async () => {});
    expect(manual.shows).toHaveLength(2);
    expect(app.view.getByTestId("run-end-continue-loading")).toBeTruthy();
    await act(async () => {
      manual.earn();
      manual.close("earned");
    });
    expect(app.p().session.controller.state.reviveUsed).toBe(true);
    expect(app.p().session.controller.state.status).toBe("playing");
    await app.view.unmount();
  });

  it("the exits work again once the advertisement has given up", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 }));
    await act(async () => {
      manual.close("error");
    });
    await fireEvent.press(app.view.getByTestId("run-end-results"));
    expect(mockReplace).toHaveBeenCalledWith("/results");
    await app.view.unmount();
  });
});

describe("D4: the advertisement between runs is counted when it opens", () => {
  it("a game that dies while it is on screen has already kept the pace", async () => {
    const ads: AdService = {
      ...createMockAdService(),
      showInterstitial: (options = {}) => {
        options.onOpened?.();
        return new Promise(() => {});
      },
    };
    const app = await mountApp({
      ads,
      profile: { finishedRuns: 3, nextAdAtRun: 2, lastFullScreenAdAt: 0 },
    });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-play-again", {}, { timeout: 3000 }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const saved = app.savedProfile();
    expect(saved.finishedRuns).toBe(4);
    expect(saved.nextAdAtRun).toBe(6);
    expect(saved.lastFullScreenAdAt).toBeGreaterThan(0);
    await app.view.unmount();
  });
});

// Second review, I1: the blast of CONTINUE and the board of a paid Undo are
// shown after the advertisement, not under it; only the save is at the event.
describe("I1: the saved reward at the event, the shown one after the close", () => {
  it("CONTINUE: the board stays ended under the advertisement and blasts after it", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 }));
    await act(async () => {});
    await act(async () => {
      manual.earn();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(app.p().session.controller.state.status).toBe("gameOver");
    expect(savedRun(app.storage, "activeRun")?.reviveUsed).toBe(true);
    await act(async () => {
      manual.close("earned");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(app.p().session.controller.state.status).toBe("playing");
    expect(app.p().session.controller.state.reviveUsed).toBe(true);
    expect(app.p().session.controller.lastEvents.map((event) => event.type)).toContain(
      "reviveApplied",
    );
    await app.view.unmount();
  });

  it("paid Undo: the move is taken back on screen after the close", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(withUndo({ undoUses: 1 }));
    });
    await app.show(<GameScreen />);
    await fireEvent.press(app.view.getByTestId("undo-button"));
    await act(async () => {});
    await act(async () => {
      manual.earn();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(app.p().session.controller.state.turn).toBe(2);
    expect(savedRun(app.storage, "activeRun")?.turn).toBe(1);
    await act(async () => {
      manual.close("earned");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(app.p().session.controller.state.turn).toBe(1);
    expect(app.p().session.controller.state.undoUses).toBe(2);
    await app.view.unmount();
  });
});

describe("third review, M-b: an earned reward whose show ends in error", () => {
  it("CONTINUE is still applied on screen after an earned event", async () => {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 }));
    await act(async () => {});
    await act(async () => {
      manual.earn();
      manual.close("error");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(app.p().session.controller.state.reviveUsed).toBe(true);
    expect(app.p().session.controller.state.status).toBe("playing");
    await app.view.unmount();
  });
});

// Retest leftover R2 (2027-01-01): during CONTINUE's wait PLAY AGAIN and "see
// results" looked normal but ignored taps for up to six seconds. Either now
// gives the request up and leaves at once; the advertisement, if it comes, is
// never shown over the next screen and grants nothing.
describe("R2: leaving while CONTINUE waits for its advertisement", () => {
  async function waitingForContinue() {
    const manual = manualAds();
    const app = await mountApp({ ads: manual.ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 }));
    await act(async () => {});
    expect(app.view.getByTestId("run-end-continue-loading")).toBeTruthy();
    return { manual, app };
  }

  it("PLAY AGAIN gives the request up and starts the next run, whose Pause opens at once", async () => {
    const { manual, app } = await waitingForContinue();
    expect(app.view.getByTestId("run-end-play-again").props.accessibilityState.disabled).toBe(
      false,
    );

    await fireEvent.press(app.view.getByTestId("run-end-play-again"));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(manual.shows[0].options.stillWanted?.()).toBe(false);
    expect(app.p().session.controller.state.status).toBe("playing");
    expect(app.p().session.controller.state.score).toBe(0);
    expect(app.view.queryByTestId("run-end-panel")).toBeNull();

    // Nothing holds the new run: Pause opens at once.
    await fireEvent.press(app.view.getByTestId("pause-button"));
    expect(app.view.getByTestId("pause-overlay")).toBeTruthy();

    // The advertisement that would have come is never shown, grants nothing.
    await act(async () => {
      manual.close("unavailable");
    });
    expect(app.p().session.controller.state.reviveUsed).toBe(false);
    expect(app.p().session.controller.state.score).toBe(0);
    await app.view.unmount();
  });

  it("see results gives the request up and opens the results at once", async () => {
    const { manual, app } = await waitingForContinue();

    await fireEvent.press(app.view.getByTestId("run-end-results"));
    expect(mockReplace).toHaveBeenCalledWith("/results");
    expect(manual.shows[0].options.stillWanted?.()).toBe(false);
    await app.view.unmount();
  });

  it("once the advertisement is being shown the exits wait; both work after it closes", async () => {
    const { manual, app } = await waitingForContinue();
    await act(async () => {
      manual.shows[0].options.onShowing?.();
    });

    await fireEvent.press(app.view.getByTestId("run-end-play-again"));
    await fireEvent.press(app.view.getByTestId("run-end-results"));
    expect(app.p().session.controller.state.status).toBe("gameOver");
    expect(mockReplace).not.toHaveBeenCalledWith("/results");

    await act(async () => {
      manual.close("closed");
    });
    await fireEvent.press(app.view.getByTestId("run-end-results"));
    expect(mockReplace).toHaveBeenCalledWith("/results");
    await app.view.unmount();
  });
});

// Review of the retest leftovers, minor 2: after PLAY AGAIN gave CONTINUE's
// request up, CONTINUE must not start a new one while the panel is leaving,
// or it would hold the next run for the tap's wait. The panel's one-way latch
// already prevents it; this pins that.
describe("R2 review: CONTINUE while the panel is leaving", () => {
  it("is ignored once PLAY AGAIN has given its request up", async () => {
    const manual = manualAds();
    const ads: AdService = { ...manual.ads, requestConsent: () => new Promise(() => {}) };
    const app = await mountApp({ ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-continue", {}, { timeout: 3000 }));
    await act(async () => {});
    await fireEvent.press(app.view.getByTestId("run-end-play-again"));
    await act(async () => {});
    // Leaving waits here (the consent information has not come).
    expect(app.view.getByTestId("run-end-panel")).toBeTruthy();

    await fireEvent.press(app.view.getByTestId("run-end-continue"));
    await act(async () => {});
    expect(manual.shows).toHaveLength(1);
    await app.view.unmount();
  });
});

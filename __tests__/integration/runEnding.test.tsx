import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { useEffect, type ReactNode } from "react";

import GameScreen, { GameScreenContent, GameView } from "../../app/game";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import { useGameController, type GameController } from "../../src/hooks/useGameController";
import { AdServiceProvider } from "../../src/services/ads";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { AnalyticsServiceProvider } from "../../src/services/analytics/AnalyticsServiceProvider";
import { createMemoryAnalyticsService } from "../../src/services/analytics/MemoryAnalyticsService";
import { AudioServiceProvider } from "../../src/services/audio";
import {
  createMemoryStorageService,
  STORAGE_KEYS,
  StorageServiceProvider,
} from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import { GameSessionProvider, useGameSession } from "../../src/state/GameSessionProvider";
import { ProfileProvider } from "../../src/state/ProfileProvider";
import { SettingsProvider } from "../../src/state/SettingsProvider";
import { OnceRunHeld } from "../fixtures/screenHarness";

const NOW = 1_752_800_000_000;

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
}));

function emptyGrid(): GridCell[][] {
  return Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
}

function endedRun(score = 900): GameState {
  return {
    ...createInitialGameState("ended-run", NOW),
    hand: [{ handId: "h-left", shapeId: "square2x2", colorId: "purple", live: false }],
    score,
    piecesPlaced: 10,
    status: "gameOver",
  };
}

/** A live run with a fuse and its free Freeze spent: the next Freeze asks for
 *  an advertisement. */
function paidFusedRun(): GameState {
  const grid = emptyGrid();
  grid[0][0] = { kind: "timed", pieceInstanceId: "t1", colorId: "cyan" };
  grid[0][1] = { kind: "timed", pieceInstanceId: "t1", colorId: "cyan" };
  return {
    ...createInitialGameState("pending-run", NOW),
    grid,
    activeTimers: {
      t1: {
        id: "t1",
        shapeId: "domino",
        remainingTurns: 2,
        placedOnTurn: 1,
        colorId: "cyan",
        core: { row: 0, column: 0 },
      },
    },
    hand: [{ handId: "h-spare", shapeId: "single", colorId: "amber", live: true }],
    rewardedFreezeUses: 1,
    rewardedDefuseUses: 1,
  };
}

describe("the end of a normal run", () => {
  it("first shows the lost board with NO SPACE LEFT over the shelf, then the panel", async () => {
    const result = await render(
      <GameScreenContent
        controllerOptions={{ seed: "s", now: () => NOW, initialState: endedRun() }}
        boardSize={328}
      />,
    );
    expect(result.getByTestId("run-end-label")).toHaveTextContent("NO SPACE LEFT");
    expect(result.getByTestId("game-board")).toBeTruthy();
    expect(result.queryByTestId("run-end-panel")).toBeNull();
    expect(result.queryByTestId("game-over-overlay")).toBeNull();

    expect(await result.findByTestId("run-end-panel", {}, { timeout: 3000 })).toBeTruthy();
    expect(result.getByTestId("game-board")).toBeTruthy();
    expect(result.queryByTestId("game-over-overlay")).toBeNull();
  });

  it("the ending beat plays again after a continue", async () => {
    const held: { controller: GameController | null } = { controller: null };
    function Harness() {
      const live = useGameController({ seed: "s", now: () => NOW, initialState: endedRun() });
      useEffect(() => {
        held.controller = live;
      });
      return <GameView controller={live} boardSize={328} />;
    }
    const result = await render(
      <StorageServiceProvider service={createMemoryStorageService()}>
        <SettingsProvider>
          <AudioServiceProvider>
            <AdServiceProvider>
              <Harness />
            </AdServiceProvider>
          </AudioServiceProvider>
        </SettingsProvider>
      </StorageServiceProvider>,
    );
    expect(await result.findByTestId("run-end-panel", {}, { timeout: 3000 })).toBeTruthy();

    await act(async () => {
      expect(held.controller?.revive()).toBe(true);
    });
    expect(result.queryByTestId("run-end-panel")).toBeNull();
    const continued = held.controller?.state;
    if (!continued) throw new Error("no controller");
    await act(async () => held.controller?.hydrate({ ...continued, status: "gameOver" }));

    // The same run ended again: first the lost board, then the panel.
    expect(result.getByTestId("run-end-label")).toHaveTextContent("NO SPACE LEFT");
    expect(result.queryByTestId("run-end-panel")).toBeNull();
    expect(await result.findByTestId("run-end-panel", {}, { timeout: 3000 })).toBeTruthy();
  });

  it("opens the results from see results, as END RUN did", async () => {
    const onResults = jest.fn();
    const result = await render(
      <GameScreenContent
        controllerOptions={{ seed: "s", now: () => NOW, initialState: endedRun() }}
        boardSize={328}
        onResults={onResults}
      />,
    );
    await fireEvent.press(await result.findByTestId("run-end-results", {}, { timeout: 3000 }));
    await fireEvent.press(result.getByTestId("run-end-results"));
    expect(onResults).toHaveBeenCalledTimes(1);
  });

  it("lets neither button through while a reward is pending", async () => {
    const hanging: AdService = {
      ...createMockAdService(),
      showRewarded: () => new Promise(() => {}),
    };
    const onRestart = jest.fn();
    const onResults = jest.fn();
    const held: { controller: GameController | null } = { controller: null };
    function Harness() {
      const live = useGameController({ seed: "s", now: () => NOW, initialState: paidFusedRun() });
      useEffect(() => {
        held.controller = live;
      });
      return (
        <GameView controller={live} boardSize={328} onRestart={onRestart} onResults={onResults} />
      );
    }
    const result = await render(
      <StorageServiceProvider service={createMemoryStorageService()}>
        <SettingsProvider>
          <AudioServiceProvider>
            <AdServiceProvider service={hanging}>
              <Harness />
            </AdServiceProvider>
          </AudioServiceProvider>
        </SettingsProvider>
      </StorageServiceProvider>,
    );
    await fireEvent.press(result.getByTestId("freeze-button"));
    // The run ends while the advertisement is still showing.
    await act(async () => held.controller?.hydrate(endedRun()));
    await fireEvent.press(await result.findByTestId("run-end-play-again", {}, { timeout: 3000 }));
    await fireEvent.press(result.getByTestId("run-end-results"));
    expect(onRestart).not.toHaveBeenCalled();
    expect(onResults).not.toHaveBeenCalled();
  });
});

describe("PLAY AGAIN on the real game screen", () => {
  beforeEach(() => mockReplace.mockClear());

  it("starts a fresh run in one tap, the old one ended and counted once", async () => {
    const storage = createMemoryStorageService();
    storage.seed(
      STORAGE_KEYS.profile,
      JSON.stringify({ ...defaultProfile(NOW), totalRuns: 3, tutorialCompleted: true }),
    );
    const analytics = createMemoryAnalyticsService();
    function Providers({ children }: { children: ReactNode }) {
      return (
        <StorageServiceProvider service={storage}>
          <SettingsProvider>
            <AudioServiceProvider>
              <AdServiceProvider>
                <AnalyticsServiceProvider service={analytics}>
                  <ProfileProvider>
                    <GameSessionProvider>{children}</GameSessionProvider>
                  </ProfileProvider>
                </AnalyticsServiceProvider>
              </AdServiceProvider>
            </AudioServiceProvider>
          </SettingsProvider>
        </StorageServiceProvider>
      );
    }
    const probe: { session: ReturnType<typeof useGameSession> | null } = { session: null };
    function Probe() {
      const current = useGameSession();
      useEffect(() => {
        probe.session = current;
      });
      return null;
    }
    const live = () => {
      if (!probe.session) throw new Error("the session is not up yet");
      return probe.session;
    };
    const result = await render(
      <Providers>
        <Probe />
        <OnceRunHeld>
          <GameScreen />
        </OnceRunHeld>
      </Providers>,
    );
    await waitFor(() => expect(probe.session?.hydrated).toBe(true));
    await act(async () => live().startNewRun());
    await act(async () =>
      live().controller.hydrate({ ...live().controller.state, ...endRunPatch }),
    );

    await fireEvent.press(await result.findByTestId("run-end-play-again", {}, { timeout: 3000 }));

    await waitFor(() => expect(live().controller.state.status).toBe("playing"));
    expect(live().controller.state.score).toBe(0);
    expect(result.queryByTestId("run-end-panel")).toBeNull();
    const lifecycle = analytics.events
      .map((event) => event.name)
      .filter((name) => name === "run_start" || name === "run_end");
    expect(lifecycle).toEqual(["run_start", "run_end", "run_start"]);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("leaving an ended run from the pause menu", () => {
  beforeEach(() => mockReplace.mockClear());

  it("Home from the pause menu during the ending beat counts a run that could still continue", async () => {
    const storage = createMemoryStorageService();
    storage.seed(
      STORAGE_KEYS.profile,
      JSON.stringify({ ...defaultProfile(NOW), totalRuns: 3, tutorialCompleted: true }),
    );
    const probe: { session: ReturnType<typeof useGameSession> | null } = { session: null };
    function Probe() {
      const current = useGameSession();
      useEffect(() => {
        probe.session = current;
      });
      return null;
    }
    const live = () => {
      if (!probe.session) throw new Error("the session is not up yet");
      return probe.session;
    };
    const result = await render(
      <StorageServiceProvider service={storage}>
        <SettingsProvider>
          <AudioServiceProvider>
            <AdServiceProvider>
              <ProfileProvider>
                <GameSessionProvider>
                  <Probe />
                  <OnceRunHeld>
                    <GameScreen />
                  </OnceRunHeld>
                </GameSessionProvider>
              </ProfileProvider>
            </AdServiceProvider>
          </AudioServiceProvider>
        </SettingsProvider>
      </StorageServiceProvider>,
    );
    await waitFor(() => expect(probe.session?.hydrated).toBe(true));
    await act(async () => live().startNewRun());
    await act(async () =>
      live().controller.hydrate({ ...live().controller.state, ...endRunPatch }),
    );
    expect(result.queryByTestId("run-end-panel")).toBeNull();

    await fireEvent.press(result.getByTestId("pause-button"));
    await fireEvent.press(await result.findByTestId("pause-home-button"));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
    await waitFor(() =>
      expect(JSON.parse(storage.store.get(STORAGE_KEYS.profile) ?? "{}")).toMatchObject({
        totalRuns: 4,
        bestScore: 900,
      }),
    );
  });
});

const endRunPatch: Partial<GameState> = { score: 900, piecesPlaced: 10, status: "gameOver" };

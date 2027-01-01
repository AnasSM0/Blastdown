import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { useEffect, type ReactNode } from "react";

import GameScreen from "../../app/game";
import type { AdPace } from "../../src/domain/adPace";
import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import { createDailyGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { AdServiceProvider } from "../../src/services/ads";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { AudioServiceProvider } from "../../src/services/audio";
import { STORAGE_KEYS } from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import {
  createMemoryStorageService,
  type MemoryStorageService,
} from "../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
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

/** A normal run that ended with its continue still unused. */
const ENDED: Partial<GameState> = { score: 900, piecesPlaced: 10, status: "gameOver" };

type Shown = { count: number; statusWhenShown: GameState["status"][] };

/** The stand-in, recording each advertisement between runs and what the game
 *  screen showed when it appeared. */
function adsRecording(read: () => GameState["status"]): { ads: AdService; shown: Shown } {
  const base = createMockAdService();
  const shown: Shown = { count: 0, statusWhenShown: [] };
  const ads: AdService = {
    ...base,
    async showInterstitial() {
      shown.count += 1;
      shown.statusWhenShown.push(read());
      return "shown";
    },
  };
  return { ads, shown };
}

async function launch(pace: Partial<AdPace>) {
  const storage: MemoryStorageService = createMemoryStorageService();
  storage.seed(
    STORAGE_KEYS.profile,
    JSON.stringify({ ...defaultProfile(NOW), totalRuns: 3, tutorialCompleted: true, ...pace }),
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
  const { ads, shown } = adsRecording(() => live().controller.state.status);
  function Providers({ children }: { children: ReactNode }) {
    return (
      <StorageServiceProvider service={storage}>
        <SettingsProvider>
          <AudioServiceProvider>
            <AdServiceProvider service={ads}>
              <ProfileProvider>
                <GameSessionProvider>{children}</GameSessionProvider>
              </ProfileProvider>
            </AdServiceProvider>
          </AudioServiceProvider>
        </SettingsProvider>
      </StorageServiceProvider>
    );
  }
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
  const saved = () => JSON.parse(storage.store.get(STORAGE_KEYS.profile) ?? "{}") as AdPace;
  return { result, live, shown, saved };
}

describe("the advertisement between runs (stage 4a)", () => {
  beforeEach(() => mockReplace.mockClear());

  it("PLAY AGAIN after the second finished run shows the between-runs advertisement before the new run", async () => {
    const { result, live, shown, saved } = await launch({ finishedRuns: 1, nextAdAtRun: 2 });
    await act(async () => live().controller.hydrate({ ...live().controller.state, ...ENDED }));

    // The panel still offers the continue: the run is counted on leaving it.
    expect(await result.findByTestId("run-end-continue", {}, { timeout: 3000 })).toBeTruthy();
    await fireEvent.press(result.getByTestId("run-end-play-again"));

    await waitFor(() => expect(live().controller.state.status).toBe("playing"));
    expect(live().controller.state.score).toBe(0);
    expect(shown).toEqual({ count: 1, statusWhenShown: ["gameOver"] });
    await waitFor(() => expect(saved()).toMatchObject({ finishedRuns: 2, nextAdAtRun: 4 }));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("PLAY AGAIN after the first finished run shows none", async () => {
    const { result, live, shown, saved } = await launch({ finishedRuns: 0, nextAdAtRun: 2 });
    await act(async () => live().controller.hydrate({ ...live().controller.state, ...ENDED }));

    await fireEvent.press(await result.findByTestId("run-end-play-again", {}, { timeout: 3000 }));

    await waitFor(() => expect(live().controller.state.status).toBe("playing"));
    expect(shown.count).toBe(0);
    await waitFor(() => expect(saved()).toMatchObject({ finishedRuns: 1, nextAdAtRun: 2 }));
  });

  it("opening results shows none", async () => {
    const { result, live, shown } = await launch({ finishedRuns: 3, nextAdAtRun: 2 });
    await act(async () => live().controller.hydrate({ ...live().controller.state, ...ENDED }));

    await fireEvent.press(await result.findByTestId("run-end-results", {}, { timeout: 3000 }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/results"));
    expect(shown.count).toBe(0);
  });

  it("restart from pause shows none", async () => {
    const { result, live, shown } = await launch({ finishedRuns: 3, nextAdAtRun: 2 });
    const before = live().controller.state.startedAt;

    await fireEvent.press(result.getByTestId("pause-button"));
    await fireEvent.press(await result.findByTestId("pause-restart-button"));
    await fireEvent.press(await result.findByTestId("restart-confirm-button"));

    await waitFor(() => expect(live().controller.state.startedAt).not.toBe(before));
    expect(shown.count).toBe(0);
  });

  it("Home from the pause menu on an ended run shows none", async () => {
    const { result, live, shown } = await launch({ finishedRuns: 3, nextAdAtRun: 2 });
    await act(async () => live().controller.hydrate({ ...live().controller.state, ...ENDED }));

    await fireEvent.press(result.getByTestId("pause-button"));
    await fireEvent.press(await result.findByTestId("pause-home-button"));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
    expect(shown.count).toBe(0);
  });

  it("a Daily ending shows none", async () => {
    const { result, live, shown } = await launch({ finishedRuns: 3, nextAdAtRun: 2 });
    const daily: GameState = {
      ...createDailyGameState(dailyPuzzleFor("2026-12-22"), true, NOW),
      status: "gameOver",
    };
    await act(async () => live().controller.hydrate(daily));

    await fireEvent.press(await result.findByTestId("end-run-button", {}, { timeout: 3000 }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/daily-results"));
    expect(shown.count).toBe(0);
  });
});

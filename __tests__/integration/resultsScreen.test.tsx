import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { BackHandler } from "react-native";

// Imported at module scope, not required inside the test: `jest.mock` calls are
// hoisted above imports, and loading the route here keeps its (substantial)
// first-time transform cost out of whichever test happens to run first.
import ResultsScreen from "../../app/results";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { AdServiceProvider } from "../../src/services/ads";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { AudioServiceProvider } from "../../src/services/audio";
import * as playtestSignal from "../../src/services/playtest/signal";
import { runId } from "../../src/services/profile/settlement";
import { StorageServiceProvider, createMemoryStorageService } from "../../src/services/storage";
import { SettingsProvider } from "../../src/state/SettingsProvider";

const NOW = 1_752_800_000_000;
const mockReplace = jest.fn();
const mockStartNewRun = jest.fn();
const mockSettle = jest.fn();
const mockClearActiveRun = jest.fn();
const mockSettleAndClearRun = jest.fn();
const mockBack = jest.fn();
let mockProfileBest = 20000;
let mockBestAtSettlement: { runId: string; best: number } | null = null;
// The pace of advertisements between runs, as the newest profile has it.
let mockPace = { finishedRuns: 1, nextAdAtRun: 2, lastFullScreenAdAt: 0 };
const mockUpdateProfile = jest.fn(() => Promise.resolve(true));

const mockFinishedState: GameState = {
  ...createInitialGameState("results-seed", NOW),
  status: "gameOver",
  score: 14200,
  bestCombo: 12,
  linesCleared: 48,
  piecesDefused: 156,
  explosions: 22,
  rubbleCleared: 89,
};

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn(), back: mockBack }),
}));

jest.mock("../../src/state/GameSessionProvider", () => ({
  useGameSession: () => ({
    controller: { state: mockFinishedState },
    startNewRun: mockStartNewRun,
    clearActiveRun: mockClearActiveRun,
    settleCurrentRun: mockSettle,
    settleAndClearRun: mockSettleAndClearRun,
    loaded: "normal",
    bestAtSettlement: mockBestAtSettlement,
  }),
}));

jest.mock("../../src/state/ProfileProvider", () => ({
  useProfile: () => ({
    profile: { bestScore: mockProfileBest, bolts: 500 },
    loaded: true,
    updateProfile: mockUpdateProfile,
    readProfile: () => ({ bestScore: mockProfileBest, bolts: 500, ...mockPace }),
  }),
}));

describe("results route", () => {
  let hardwareBack: Parameters<typeof BackHandler.addEventListener>[1] | undefined;
  let backSubscription: jest.SpyInstance;
  let playtestActionSpy: jest.SpyInstance;

  beforeEach(() => {
    mockReplace.mockClear();
    mockStartNewRun.mockClear();
    mockSettle.mockClear();
    mockClearActiveRun.mockClear();
    mockSettleAndClearRun.mockClear();
    mockBack.mockClear();
    mockProfileBest = 20000;
    mockBestAtSettlement = null;
    mockPace = { finishedRuns: 1, nextAdAtRun: 2, lastFullScreenAdAt: 0 };
    mockUpdateProfile.mockClear();
    playtestActionSpy = jest.spyOn(playtestSignal, "recordPlaytestAction").mockImplementation();
    hardwareBack = undefined;
    backSubscription = jest
      .spyOn(BackHandler, "addEventListener")
      .mockImplementation((_event, handler) => {
        hardwareBack = handler;
        return { remove: jest.fn() };
      });
  });

  afterEach(() => {
    backSubscription.mockRestore();
    playtestActionSpy.mockRestore();
  });

  function renderResults(ads: AdService = createMockAdService()) {
    // Mirrors the real provider stack (app/_layout): the route plays the shared
    // reward outcome feedback, which reads the persisted sound/haptics settings
    // and the audio service.
    return render(
      <StorageServiceProvider service={createMemoryStorageService()}>
        <SettingsProvider>
          <AudioServiceProvider>
            <AdServiceProvider service={ads}>
              <ResultsScreen />
            </AdServiceProvider>
          </AudioServiceProvider>
        </SettingsProvider>
      </StorageServiceProvider>,
    );
  }

  it("shows the finished run's V1 stats and best score without legacy rewards", async () => {
    const result = await renderResults();
    // The number counts up on screen; its spoken label is final from the start.
    expect(result.getByLabelText("Final score 14,200")).toBeTruthy();
    await waitFor(() => expect(result.getByTestId("results-score")).toHaveTextContent("14,200"));
    expect(result.getByTestId("results-best").props.children).toEqual(["BEST: ", "20,000"]);
    expect(result.queryByText(/bolts/i)).toBeNull();
    expect(result.queryByTestId("double-bolts-button")).toBeNull();
    expect(result.getByText("x12")).toBeTruthy();
    expect(result.getByText("156")).toBeTruthy();
  });

  it("calls the run a new best when it beat the best it was played against", async () => {
    // Settled: the saved best is already this run's score.
    mockProfileBest = 14200;
    mockBestAtSettlement = { runId: runId(mockFinishedState), best: 13000 };
    const result = await renderResults();
    expect(result.getByTestId("results-next")).toHaveTextContent("NEW BEST!");
  });

  it("does not call a run that only equalled the old best a new best", async () => {
    mockProfileBest = 14200;
    mockBestAtSettlement = { runId: runId(mockFinishedState), best: 14200 };
    const result = await renderResults();
    expect(result.getByTestId("results-next")).not.toHaveTextContent("NEW BEST!");
  });

  it("settles the finished run exactly once on mount", async () => {
    await renderResults();
    // Counted, and cleared once the count is saved (the session's
    // settleAndClearRun, playtest finding F8).
    expect(mockSettleAndClearRun).toHaveBeenCalledTimes(1);
  });

  it("Play Again starts a fresh run and navigates to the game", async () => {
    const result = await renderResults();
    await fireEvent.press(result.getByTestId("play-again-button"));
    await waitFor(() => expect(mockStartNewRun).toHaveBeenCalledTimes(1));
    expect(mockReplace).toHaveBeenCalledWith("/game");
    expect(playtestActionSpy).toHaveBeenCalledWith("play_again");
  });

  it("Home returns to the menu", async () => {
    const result = await renderResults();
    await fireEvent.press(result.getByTestId("results-home-button"));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
    expect(playtestActionSpy).toHaveBeenCalledWith("results_home");
  });

  it("coalesces rapid duplicate Home presses", async () => {
    const result = await renderResults();
    const home = result.getByTestId("results-home-button");

    await fireEvent.press(home);
    await fireEvent.press(home);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith("/");
  });

  it("hardware Back replaces Results with Home and never reveals completed gameplay", async () => {
    await renderResults();

    await act(async () => {
      expect(hardwareBack).toBeDefined();
      expect(hardwareBack?.({ type: "hardwareBackPress", timeStamp: Date.now() })).toBe(true);
    });

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("coalesces rapid duplicate Play Again presses", async () => {
    const result = await renderResults();
    const playAgain = result.getByTestId("play-again-button");

    await fireEvent.press(playAgain);
    await fireEvent.press(playAgain);

    await waitFor(() => expect(mockStartNewRun).toHaveBeenCalledTimes(1));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith("/game");
  });

  describe("the advertisement between runs (stage 4a)", () => {
    function recording() {
      const order: string[] = [];
      const ads: AdService = {
        ...createMockAdService(),
        async showInterstitial() {
          order.push("ad");
          return "shown";
        },
      };
      mockReplace.mockImplementation((path: string) => order.push(`replace ${path}`));
      return { ads, order };
    }
    afterEach(() => mockReplace.mockReset());

    it("HOME from results shows it when due", async () => {
      mockPace = { finishedRuns: 2, nextAdAtRun: 2, lastFullScreenAdAt: 0 };
      const { ads, order } = recording();
      const result = await renderResults(ads);

      await fireEvent.press(result.getByTestId("results-home-button"));

      await waitFor(() => expect(order).toEqual(["ad", "replace /"]));
      expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
    });

    it("PLAY AGAIN from results shows it when due, before the new run", async () => {
      mockPace = { finishedRuns: 2, nextAdAtRun: 2, lastFullScreenAdAt: 0 };
      const { ads, order } = recording();
      mockStartNewRun.mockImplementation(() => order.push("new run"));
      const result = await renderResults(ads);

      await fireEvent.press(result.getByTestId("play-again-button"));

      await waitFor(() => expect(order).toEqual(["ad", "new run", "replace /game"]));
      mockStartNewRun.mockReset();
    });

    it("HOME from results shows none when none is due", async () => {
      const { ads, order } = recording();
      const result = await renderResults(ads);

      await fireEvent.press(result.getByTestId("results-home-button"));

      await waitFor(() => expect(order).toEqual(["replace /"]));
    });
  });
});

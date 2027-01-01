/* eslint-disable import/first */
/**
 * Playtest finding F11 (2027-01-01). The Android manifest accepts
 * `blastdown://` links, so `/results` and `/game` can be opened without the
 * button that normally leads there. Without a matching run in the session
 * they go Home, and opening one by link never settles, deletes or replaces a
 * live run, nor plays a run that is never saved.
 */
import { act } from "@testing-library/react-native";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: () => {},
}));

import GameScreen from "../../app/game";
import ResultsScreen from "../../app/results";
import { STORAGE_KEYS } from "../../src/services/storage";
import { endedRunWithFuses, oneMoveFromTheEnd } from "../fixtures/continueBoards";
import { SCREEN_NOW, mountApp } from "../fixtures/screenHarness";

beforeEach(() => mockReplace.mockClear());

describe("F11: routes opened by a link", () => {
  it("/results over a live run goes Home and leaves the run alone", async () => {
    const app = await mountApp({ profile: { bestScore: 100, totalRuns: 3 } });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(oneMoveFromTheEnd(SCREEN_NOW));
    });
    await app.show(<GameScreen />);
    await act(async () => {
      await app.p().session.flushActiveRun();
    });
    mockReplace.mockClear();

    await app.show(<ResultsScreen />);
    await act(async () => {});

    expect(mockReplace).toHaveBeenCalledWith("/");
    expect(app.storage.store.has(STORAGE_KEYS.activeRun)).toBe(true);
    expect(app.p().session.canContinue).toBe(true);
    expect(app.savedProfile().totalRuns).toBe(3);
    expect(app.analytics.count("run_end")).toBe(0);
    await app.view.unmount();
  });

  it("/results at a fresh launch goes Home and counts nothing", async () => {
    const app = await mountApp({ profile: { totalRuns: 3 } });
    await app.show(<ResultsScreen />);
    await act(async () => {});

    expect(mockReplace).toHaveBeenCalledWith("/");
    expect(app.savedProfile().totalRuns).toBe(3);
    expect(app.analytics.count("run_end")).toBe(0);
    expect(app.analytics.count("results_view")).toBe(0);
    await app.view.unmount();
  });

  it("/game at a fresh launch goes Home instead of playing a run that is never saved", async () => {
    const app = await mountApp();
    await app.show(<GameScreen />);
    await act(async () => {});

    expect(mockReplace).toHaveBeenCalledWith("/");
    expect(app.storage.store.has(STORAGE_KEYS.activeRun)).toBe(false);
    await app.view.unmount();
  });

  it("/game for an ended run already counted at Home goes Home, so it cannot be continued uncounted", async () => {
    const app = await mountApp({ profile: { bestScore: 1234 } });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    // Home from Pause during the ending beat counts the run and leaves.
    await act(async () => {
      await app.p().session.settleCurrentRun();
    });
    await app.show(null);
    mockReplace.mockClear();

    await app.show(<GameScreen />);
    await act(async () => {});

    expect(mockReplace).toHaveBeenCalledWith("/");
    await app.view.unmount();
  });

  it("the normal ways in still open the game and the results", async () => {
    const app = await mountApp();
    await act(async () => {
      app.p().session.startNewRun();
    });
    await app.show(<GameScreen />);
    await act(async () => {});
    expect(mockReplace).not.toHaveBeenCalledWith("/");

    await act(async () => {
      app.p().session.controller.hydrate({ ...endedRunWithFuses(), reviveUsed: true });
    });
    await app.show(<ResultsScreen />);
    await act(async () => {});
    expect(mockReplace).not.toHaveBeenCalledWith("/");
    expect(app.view.getByTestId("results-screen")).toBeTruthy();
    await app.view.unmount();
  });

  // Review of the playtest fixes, Minor 4: the buttons start the run and
  // navigate in the same tick; the game must still open.
  it("a run started in the same update as the game screen opens it", async () => {
    const app = await mountApp();
    await act(async () => {
      app.p().session.startNewRun();
      await app.rerender(<GameScreen />);
    });
    await act(async () => {});
    expect(mockReplace).not.toHaveBeenCalledWith("/");
    expect(app.view.queryByTestId("pause-button")).not.toBeNull();
    await app.view.unmount();
  });
});

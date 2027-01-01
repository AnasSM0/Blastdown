/* eslint-disable import/first */
/**
 * Playtest finding F10 and two deferred minors of the stage 4a-1 ledger
 * (2027-01-01). The advertisement between runs is never asked for once the
 * leaving screen is gone or the next run has begun; the results screen does
 * nothing after it has closed; and Pause cannot open while PLAY AGAIN waits.
 */
import { act, fireEvent } from "@testing-library/react-native";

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
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { endedRunWithFuses } from "../fixtures/continueBoards";
import { mountApp } from "../fixtures/screenHarness";

/** Mock advertisements whose consent step waits until `release` is called. */
function slowConsentAds() {
  const base = createMockAdService();
  let release: () => void = () => {};
  let interstitialAsks = 0;
  const ads: AdService = {
    ...base,
    requestConsent: () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    showInterstitial: async () => {
      interstitialAsks += 1;
      return "shown";
    },
  };
  return {
    ads,
    release: () => release(),
    asks: () => interstitialAsks,
  };
}

// One advertisement between runs is due once this run is counted.
const DUE = { finishedRuns: 3, nextAdAtRun: 2, lastFullScreenAdAt: 0 };

beforeEach(() => mockReplace.mockClear());

describe("F10: the advertisement between runs after the leaving screen is gone", () => {
  it("is not asked for when the game screen closed and a new run began during the wait", async () => {
    const slow = slowConsentAds();
    const app = await mountApp({ ads: slow.ads, profile: DUE });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-play-again", {}, { timeout: 3000 }));

    // A reminder tap takes the player Home, and they start a new run there.
    await app.show(null);
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      slow.release();
    });
    await act(async () => {});

    expect(slow.asks()).toBe(0);
    expect(app.p().session.controller.state.status).toBe("playing");
    await app.view.unmount();
  });

  it("is still shown when the player simply waits on the panel", async () => {
    const slow = slowConsentAds();
    const app = await mountApp({ ads: slow.ads, profile: DUE });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-play-again", {}, { timeout: 3000 }));
    await act(async () => {
      slow.release();
    });
    await act(async () => {});
    expect(slow.asks()).toBe(1);
    await app.view.unmount();
  });

  it("the results screen closed during the wait starts no run and asks for nothing", async () => {
    const slow = slowConsentAds();
    const app = await mountApp({ ads: slow.ads, profile: DUE });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate({ ...endedRunWithFuses(), reviveUsed: true });
    });
    await app.show(<ResultsScreen />);
    const generation = app.p().session.sessionGeneration;
    await fireEvent.press(app.view.getByTestId("play-again-button"));
    await app.show(null);
    await act(async () => {
      slow.release();
    });
    await act(async () => {});

    expect(slow.asks()).toBe(0);
    expect(app.p().session.sessionGeneration).toBe(generation);
    expect(mockReplace).not.toHaveBeenCalledWith("/game");
    await app.view.unmount();
  });
});

describe("Pause during the wait after PLAY AGAIN", () => {
  it("does not open, so Restart cannot start a second run", async () => {
    const slow = slowConsentAds();
    const app = await mountApp({ ads: slow.ads, profile: DUE });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(endedRunWithFuses());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(await app.view.findByTestId("run-end-play-again", {}, { timeout: 3000 }));
    await fireEvent.press(app.view.getByTestId("pause-button"));
    expect(app.view.queryByTestId("pause-overlay")).toBeNull();

    await act(async () => {
      slow.release();
    });
    await act(async () => {});
    // The new run has begun; Pause works again.
    expect(app.p().session.controller.state.status).toBe("playing");
    await fireEvent.press(app.view.getByTestId("pause-button"));
    expect(app.view.queryByTestId("pause-overlay")).not.toBeNull();
    await app.view.unmount();
  });
});

/* eslint-disable import/first */
/**
 * Retest leftover R3 (2027-01-01). On 1 of 3 cleared profiles the first due
 * advertisement between runs did not show: the device log had no advertisement
 * request when run 1 was left, and the first one came about when the due one
 * should have shown. Whatever made the earlier attempts load nothing (Google's
 * consent information or the start of the advertisement system failing or
 * running out of time), nothing tried again until the leave at which the
 * advertisement was due, and that leave never waits for a load. Each normal
 * run, once a run has finished, now loads it again early in the run.
 */
jest.mock("react-native-google-mobile-ads", () => ({
  __esModule: true,
  default: () => ({ initialize: () => Promise.resolve() }),
  AdEventType: { CLOSED: "closed", ERROR: "error", LOADED: "loaded", OPENED: "opened" },
  AdsConsent: {},
  AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: "required" },
  AdsConsentStatus: {},
  InterstitialAd: { createForAdRequest: jest.fn() },
  RewardedAdEventType: { EARNED_REWARD: "earned_reward", LOADED: "rewarded_loaded" },
  RewardedAd: { createForAdRequest: jest.fn() },
}));

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
}));

import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { useEffect, type ReactNode } from "react";
import { AdEventType } from "react-native-google-mobile-ads";

import GameScreen from "../../app/game";
import { BETWEEN_RUNS_AD_RETRY_AFTER_PLAY_MS } from "../../src/config/ads";
import type { AdPace } from "../../src/domain/adPace";
import type { GameState } from "../../src/domain/gameTypes";
import { AdServiceProvider } from "../../src/services/ads";
import {
  createGoogleMobileAdsService,
  type GoogleMobileAdsSdk,
  type NativeRewardedAd,
} from "../../src/services/ads/GoogleMobileAdsService";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { AudioServiceProvider } from "../../src/services/audio";
import { STORAGE_KEYS } from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import { createMemoryStorageService } from "../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
import { GameSessionProvider, useGameSession } from "../../src/state/GameSessionProvider";
import { ProfileProvider } from "../../src/state/ProfileProvider";
import { SettingsProvider } from "../../src/state/SettingsProvider";
import { OnceRunHeld } from "../fixtures/screenHarness";

const NOW = 1_752_800_000_000;

type Listener = Parameters<NativeRewardedAd["addAdEventsListener"]>[0];
function nativeAd() {
  const listeners = new Set<Listener>();
  const ad: NativeRewardedAd & { emit: (type: string) => void } = {
    addAdEventsListener(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load: jest.fn(),
    removeAllListeners: jest.fn(() => listeners.clear()),
    show: jest.fn(() => {
      ad.emit(AdEventType.OPENED);
      ad.emit(AdEventType.CLOSED);
      return Promise.resolve();
    }),
    emit(type) {
      for (const listener of [...listeners]) listener({ type: type as never });
    },
  };
  return ad;
}

/** Google's adapter over a fake SDK whose consent information fails the first
 *  time it is asked (the phone was offline, or Google did not answer) and
 *  answers after that. */
function googleFailingFirst() {
  const interstitials: ReturnType<typeof nativeAd>[] = [];
  let infoAsked = 0;
  const sdk: GoogleMobileAdsSdk = {
    requestConsentInfo: jest.fn(() => {
      infoAsked += 1;
      return infoAsked === 1
        ? Promise.reject(new Error("offline"))
        : Promise.resolve({ canRequestAds: true, formRequired: false });
    }),
    showConsentForm: jest.fn(() => Promise.resolve(true)),
    initialize: jest.fn(() => Promise.resolve()),
    createRewarded: jest.fn(() => nativeAd()),
    createInterstitial: jest.fn(() => {
      const ad = nativeAd();
      interstitials.push(ad);
      return ad;
    }),
    showPrivacyOptions: jest.fn(() => Promise.resolve("not-required" as const)),
  };
  const service = createGoogleMobileAdsService(
    {
      rewarded: {
        rewarded_freeze: null,
        rewarded_defuse: null,
        rewarded_undo: null,
        rewarded_streak_restore: null,
        rewarded_continue: null,
      },
      interstitial: "interstitial-unit",
    },
    sdk,
  );
  return { service, sdk, interstitials };
}

async function launch(ads: AdService, pace: Partial<AdPace>) {
  const storage = createMemoryStorageService();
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
  return { result, live };
}

const ENDED: Partial<GameState> = { score: 900, piecesPlaced: 10, status: "gameOver" };

describe("R3: the first due advertisement between runs after an attempt that loaded nothing", () => {
  beforeEach(() => mockReplace.mockClear());

  it("is loaded during the next run and shown when that run is left", async () => {
    const google = googleFailingFirst();
    // Run 1 was left: the warm-up and the leave's own load found no consent
    // information, so nothing was loaded.
    await google.service.preloadInterstitial();
    expect(google.interstitials).toHaveLength(0);

    // Run 2 starts; the advertisement is due when it is left.
    const { result, live } = await launch(google.service, { finishedRuns: 1, nextAdAtRun: 2 });
    await waitFor(() => expect(google.interstitials).toHaveLength(1));
    await act(async () => {
      google.interstitials[0].emit(AdEventType.LOADED);
    });

    await act(async () => live().controller.hydrate({ ...live().controller.state, ...ENDED }));
    await fireEvent.press(await result.findByTestId("run-end-play-again", {}, { timeout: 3000 }));

    await waitFor(() => expect(live().controller.state.status).toBe("playing"));
    expect(google.interstitials[0].show).toHaveBeenCalledTimes(1);
    await result.unmount();
  });
});

describe("R3: when a normal run loads the advertisement between runs", () => {
  function recording() {
    let preloads = 0;
    const ads: AdService = {
      ...createMockAdService(),
      async preloadInterstitial() {
        preloads += 1;
      },
    };
    return { ads, count: () => preloads };
  }

  it("at the start of a run, once a run has finished, and again after a minute of play", async () => {
    const { ads, count } = recording();
    const { result, live } = await launch(ads, { finishedRuns: 1, nextAdAtRun: 2 });
    await waitFor(() => expect(count()).toBe(1));

    // A move made a minute into the run: tried once more.
    await act(async () =>
      live().controller.hydrate({
        ...live().controller.state,
        piecesPlaced: 1,
        turn: 1,
        lastUpdatedAt: live().controller.state.startedAt + BETWEEN_RUNS_AD_RETRY_AFTER_PLAY_MS,
      }),
    );
    await waitFor(() => expect(count()).toBe(2));
    // Later moves do not ask again.
    await act(async () =>
      live().controller.hydrate({
        ...live().controller.state,
        piecesPlaced: 2,
        turn: 2,
        lastUpdatedAt: live().controller.state.lastUpdatedAt + 30_000,
      }),
    );
    await act(async () => {});
    expect(count()).toBe(2);
    await result.unmount();
  });

  it("not before any run has finished: none can be due when this one is left", async () => {
    const { ads, count } = recording();
    const { result } = await launch(ads, { finishedRuns: 0, nextAdAtRun: 2 });
    await act(async () => {});

    expect(count()).toBe(0);
    await result.unmount();
  });
});

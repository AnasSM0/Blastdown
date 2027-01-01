/* eslint-disable import/first */
jest.mock("react-native-google-mobile-ads", () => ({
  __esModule: true,
  default: () => ({ initialize: () => Promise.resolve() }),
  AdEventType: { CLOSED: "closed", ERROR: "error", LOADED: "loaded", OPENED: "opened" },
  AdsConsent: {
    requestInfoUpdate: jest.fn(async () => ({
      canRequestAds: true,
      isConsentFormAvailable: false,
      status: "NOT_REQUIRED",
      privacyOptionsRequirementStatus: "required",
    })),
    loadAndShowConsentFormIfRequired: jest.fn(async () => ({ canRequestAds: true })),
    showPrivacyOptionsForm: jest.fn(async () => ({})),
  },
  AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: "required" },
  AdsConsentStatus: {
    UNKNOWN: "UNKNOWN",
    REQUIRED: "REQUIRED",
    NOT_REQUIRED: "NOT_REQUIRED",
    OBTAINED: "OBTAINED",
  },
  InterstitialAd: { createForAdRequest: jest.fn() },
  RewardedAdEventType: { EARNED_REWARD: "earned_reward", LOADED: "rewarded_loaded" },
  RewardedAd: { createForAdRequest: jest.fn() },
}));

import { AppState } from "react-native";
import { AdEventType, InterstitialAd, RewardedAdEventType } from "react-native-google-mobile-ads";

import {
  CONSENT_FORM_LIMIT_MS,
  CONSENT_INFO_WAIT_MS,
  FULL_SCREEN_AD_OPEN_LIMIT_MS,
  INTERSTITIAL_RETURN_GRACE_MS,
  REWARDED_TAP_WAIT_MS,
} from "../../src/config/ads";
import {
  createGoogleMobileAdsService,
  type AdUnitIds,
  type ConsentInfo,
  type GoogleMobileAdsSdk,
  type NativeRewardedAd,
} from "../../src/services/ads/GoogleMobileAdsService";

type Listener = Parameters<NativeRewardedAd["addAdEventsListener"]>[0];

function nativeAd() {
  const listeners = new Set<Listener>();
  const ad: NativeRewardedAd & { emit: (type: Parameters<Listener>[0]["type"]) => void } = {
    addAdEventsListener(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load: jest.fn(),
    removeAllListeners: jest.fn(() => listeners.clear()),
    show: jest.fn(() => Promise.resolve()),
    emit(type) {
      for (const listener of [...listeners]) listener({ type });
    },
  };
  return ad;
}

const ALL_UNITS: AdUnitIds = {
  rewarded: {
    rewarded_freeze: "freeze-unit",
    rewarded_defuse: "defuse-unit",
    rewarded_undo: "undo-unit",
    rewarded_streak_restore: "streak-unit",
    rewarded_continue: "continue-unit",
  },
  interstitial: "interstitial-unit",
};

const NO_UNITS: AdUnitIds = {
  rewarded: {
    rewarded_freeze: null,
    rewarded_defuse: null,
    rewarded_undo: null,
    rewarded_streak_restore: null,
    rewarded_continue: null,
  },
  interstitial: null,
};

const ADS_ALLOWED: ConsentInfo = { canRequestAds: true, formRequired: false };
const FORM_NEEDED: ConsentInfo = { canRequestAds: false, formRequired: true };

function harness(unitIds: AdUnitIds = ALL_UNITS) {
  const ads: ReturnType<typeof nativeAd>[] = [];
  const interstitials: ReturnType<typeof nativeAd>[] = [];
  const sdk: GoogleMobileAdsSdk = {
    requestConsentInfo: jest.fn(() => Promise.resolve(ADS_ALLOWED)),
    showConsentForm: jest.fn(() => Promise.resolve(true)),
    initialize: jest.fn(() => Promise.resolve()),
    createRewarded: jest.fn(() => {
      const ad = nativeAd();
      ads.push(ad);
      return ad;
    }),
    createInterstitial: jest.fn(() => {
      const ad = nativeAd();
      interstitials.push(ad);
      return ad;
    }),
    showPrivacyOptions: jest.fn(() => Promise.resolve("shown")),
  };
  const service = createGoogleMobileAdsService(unitIds, sdk);
  return { ads, interstitials, sdk, service };
}

async function flush(times = 20) {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

async function emitLoaded(ads: ReturnType<typeof nativeAd>[]) {
  for (let index = 0; index < 20 && ads.length === 0; index += 1) await Promise.resolve();
  expect(ads).toHaveLength(1);
  ads[0].emit(RewardedAdEventType.LOADED);
  await flush(10);
}

async function loadInterstitial(h: ReturnType<typeof harness>) {
  const preload = h.service.preloadInterstitial();
  for (let index = 0; index < 20 && h.interstitials.length === 0; index += 1) {
    await Promise.resolve();
  }
  expect(h.interstitials).toHaveLength(1);
  h.interstitials[0].emit(AdEventType.LOADED);
  await preload;
}

describe("GoogleMobileAdsService", () => {
  it("returns unavailable without initializing when a unit ID is missing", async () => {
    const { sdk, service } = harness(NO_UNITS);

    await expect(service.showRewarded("rewarded_freeze")).resolves.toBe("unavailable");
    await expect(service.showRewarded("rewarded_streak_restore")).resolves.toBe("unavailable");
    expect(sdk.initialize).not.toHaveBeenCalled();
  });

  it("a rewarded_continue placement without a unit id is unavailable", async () => {
    const { sdk, service } = harness({
      ...ALL_UNITS,
      rewarded: { ...ALL_UNITS.rewarded, rewarded_continue: null },
    });

    await expect(service.showRewarded("rewarded_continue")).resolves.toBe("unavailable");
    expect(sdk.createRewarded).not.toHaveBeenCalled();
  });

  it("fails closed when UMP does not authorize ad requests", async () => {
    const { sdk, service } = harness();
    jest
      .mocked(sdk.requestConsentInfo)
      .mockResolvedValue({ canRequestAds: false, formRequired: false });

    await expect(service.showRewarded("rewarded_freeze")).resolves.toBe("error");
    expect(sdk.initialize).not.toHaveBeenCalled();
    expect(sdk.createRewarded).not.toHaveBeenCalled();
  });

  it("asks the consent form before a reward advertisement when one is needed", async () => {
    const { ads, sdk, service } = harness();
    jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);

    const shown = service.showRewarded("rewarded_freeze");
    await emitLoaded(ads);
    expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
    ads[0].emit(AdEventType.CLOSED);
    await expect(shown).resolves.toBe("closed");
  });

  it("a consent failure is not remembered: a later reward request asks again and succeeds", async () => {
    const { ads, sdk, service } = harness();
    jest.mocked(sdk.requestConsentInfo).mockRejectedValueOnce(new Error("offline"));

    await expect(service.showRewarded("rewarded_freeze")).resolves.toBe("error");

    const shown = service.showRewarded("rewarded_freeze");
    await emitLoaded(ads);
    ads[0].emit(RewardedAdEventType.EARNED_REWARD);
    ads[0].emit(AdEventType.CLOSED);
    await expect(shown).resolves.toBe("earned");
    expect(sdk.requestConsentInfo).toHaveBeenCalledTimes(2);
  });

  it("a failed start of the advertisement system is tried again next time", async () => {
    const { ads, sdk, service } = harness();
    jest.mocked(sdk.initialize).mockRejectedValueOnce(new Error("not ready"));

    await expect(service.showRewarded("rewarded_freeze")).resolves.toBe("error");

    const shown = service.showRewarded("rewarded_freeze");
    await emitLoaded(ads);
    ads[0].emit(AdEventType.CLOSED);
    await expect(shown).resolves.toBe("closed");
    expect(sdk.initialize).toHaveBeenCalledTimes(2);
  });

  it("delegates privacy choices to UMP and rechecks eligibility afterward", async () => {
    const { ads, sdk, service } = harness();
    const preload = service.preloadRewarded("rewarded_freeze");
    await emitLoaded(ads);
    await preload;

    await expect(service.showPrivacyOptions()).resolves.toBe("shown");
    expect(sdk.showPrivacyOptions).toHaveBeenCalledTimes(1);

    const secondPreload = service.preloadRewarded("rewarded_defuse");
    for (let index = 0; index < 20 && ads.length < 2; index += 1) await Promise.resolve();
    expect(sdk.requestConsentInfo).toHaveBeenCalledTimes(2);
    const secondAd = ads[1];
    secondAd.emit(RewardedAdEventType.LOADED);
    await secondPreload;
  });

  it("normalizes earned only after the native ad closes", async () => {
    const { ads, service } = harness();
    const shown = service.showRewarded("rewarded_freeze");
    await emitLoaded(ads);
    expect(ads[0].show).toHaveBeenCalledTimes(1);
    ads[0].emit(RewardedAdEventType.EARNED_REWARD);
    ads[0].emit(AdEventType.CLOSED);

    await expect(shown).resolves.toBe("earned");
  });

  it("returns closed without an earned event and error on load failure", async () => {
    const closedHarness = harness();
    const closed = closedHarness.service.showRewarded("rewarded_defuse");
    await emitLoaded(closedHarness.ads);
    closedHarness.ads[0].emit(AdEventType.CLOSED);
    await expect(closed).resolves.toBe("closed");

    const errorHarness = harness();
    const failed = errorHarness.service.showRewarded("rewarded_defuse");
    for (let index = 0; index < 20 && errorHarness.ads.length === 0; index += 1) {
      await Promise.resolve();
    }
    errorHarness.ads[0].emit(AdEventType.ERROR);
    await expect(failed).resolves.toBe("error");
  });

  it("reuses a bounded preloaded instance for the next show", async () => {
    const { ads, sdk, service } = harness();
    const preload = service.preloadRewarded("rewarded_freeze");
    await emitLoaded(ads);
    await preload;

    const shown = service.showRewarded("rewarded_freeze");
    await flush(10);
    expect(sdk.createRewarded).toHaveBeenCalledTimes(1);
    ads[0].emit(AdEventType.CLOSED);
    await expect(shown).resolves.toBe("closed");
  });

  describe("consent for advertisements between runs", () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it("requestConsent never rejects when the SDK throws", async () => {
      const { sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockRejectedValue(new Error("offline"));
      await expect(service.requestConsent()).resolves.toBeUndefined();

      jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);
      jest.mocked(sdk.showConsentForm).mockRejectedValue(new Error("web view timed out"));
      await expect(service.requestConsent()).resolves.toBeUndefined();
    });

    it("requestConsent asks the SDK once per session", async () => {
      const { sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);

      await service.requestConsent();
      await service.requestConsent();

      expect(sdk.requestConsentInfo).toHaveBeenCalledTimes(1);
      expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
    });

    it("requestConsent waits for the player's answer to the form", async () => {
      const { sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);
      let answer: (canRequestAds: boolean) => void = () => {};
      jest.mocked(sdk.showConsentForm).mockReturnValue(
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
      );

      let done = false;
      const request = service.requestConsent().then(() => {
        done = true;
      });
      await flush();
      expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
      expect(done).toBe(false);

      answer(true);
      await request;
      expect(done).toBe(true);
    });

    it("requestConsent stops waiting for slow consent information and shows no form", async () => {
      jest.useFakeTimers();
      const { sdk, service } = harness();
      let deliver: (info: ConsentInfo) => void = () => {};
      jest.mocked(sdk.requestConsentInfo).mockReturnValue(
        new Promise<ConsentInfo>((resolve) => {
          deliver = resolve;
        }),
      );

      let done = false;
      const request = service.requestConsent().then(() => {
        done = true;
      });
      await flush();
      expect(done).toBe(false);
      jest.advanceTimersByTime(CONSENT_INFO_WAIT_MS);
      await request;
      expect(done).toBe(true);

      // The answer arrives later, during the next run: no form appears then.
      deliver(FORM_NEEDED);
      await flush();
      expect(sdk.showConsentForm).not.toHaveBeenCalled();

      // The next time the player leaves a run the form is asked at once.
      await service.requestConsent();
      expect(sdk.requestConsentInfo).toHaveBeenCalledTimes(1);
      expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
    });
  });

  describe("never holding the player on slow consent (final review)", () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it("requestConsent waits for slow consent information only once a session", async () => {
      jest.useFakeTimers();
      const { sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockReturnValue(new Promise<ConsentInfo>(() => {}));

      const first = service.requestConsent();
      jest.advanceTimersByTime(CONSENT_INFO_WAIT_MS);
      await first;

      let done = false;
      const second = service.requestConsent().then(() => {
        done = true;
      });
      await flush();
      expect(done).toBe(true);
      await second;
    });

    it("after one slow wait, a failed request is asked again without waiting", async () => {
      jest.useFakeTimers();
      const { sdk, service } = harness();
      let fail: (error: Error) => void = () => {};
      jest.mocked(sdk.requestConsentInfo).mockReturnValueOnce(
        new Promise<ConsentInfo>((_resolve, reject) => {
          fail = reject;
        }),
      );
      jest.mocked(sdk.requestConsentInfo).mockReturnValue(new Promise<ConsentInfo>(() => {}));

      const first = service.requestConsent();
      jest.advanceTimersByTime(CONSENT_INFO_WAIT_MS);
      await first;
      fail(new Error("offline"));
      await flush();

      let done = false;
      const second = service.requestConsent().then(() => {
        done = true;
      });
      await flush();
      expect(done).toBe(true);
      expect(sdk.requestConsentInfo).toHaveBeenCalledTimes(2);
      await second;
    });

    it("preloadRewarded never shows the consent form", async () => {
      const { ads, sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);

      await service.preloadRewarded("rewarded_continue");

      expect(sdk.showConsentForm).not.toHaveBeenCalled();
      expect(ads).toHaveLength(0);
    });

    it("a preload that could not load does not stop the tap from asking consent and loading", async () => {
      const { ads, sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);
      await service.preloadRewarded("rewarded_continue");

      const shown = service.showRewarded("rewarded_continue");
      await emitLoaded(ads);
      expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
      ads[0].emit(AdEventType.CLOSED);
      await expect(shown).resolves.toBe("closed");
    });
  });

  describe("an advertisement between runs that never reports closing (final review)", () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it("finishes once the game has been back in front for a moment", async () => {
      const handlers: ((state: string) => void)[] = [];
      const subscription = jest
        .spyOn(AppState, "addEventListener")
        .mockImplementation((_type, handler) => {
          handlers.push(handler as (state: string) => void);
          return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
        });
      const h = harness();
      await loadInterstitial(h);
      jest.useFakeTimers();

      let result: string | null = null;
      const shown = h.service.showInterstitial().then((value) => {
        result = value;
      });
      await flush();
      handlers.forEach((handler) => handler("background"));
      handlers.forEach((handler) => handler("active"));
      jest.advanceTimersByTime(INTERSTITIAL_RETURN_GRACE_MS - 1);
      await flush();
      expect(result).toBeNull();
      jest.advanceTimersByTime(1);
      await flush();
      expect(result).toBe("shown");
      await shown;
      subscription.mockRestore();
    });
  });

  describe("the advertisement between runs", () => {
    it("preloadInterstitial does nothing before the consent answer is known", async () => {
      const { sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);

      await service.preloadInterstitial();

      expect(sdk.showConsentForm).not.toHaveBeenCalled();
      expect(sdk.initialize).not.toHaveBeenCalled();
      expect(sdk.createInterstitial).not.toHaveBeenCalled();
    });

    it("preloadInterstitial loads without a form when consent is already settled", async () => {
      const h = harness();

      await loadInterstitial(h);

      expect(h.sdk.showConsentForm).not.toHaveBeenCalled();
      expect(h.sdk.createInterstitial).toHaveBeenCalledWith("interstitial-unit");
      expect(h.interstitials[0].load).toHaveBeenCalledTimes(1);
    });

    it("preloadInterstitial loads after the player answered the form", async () => {
      const h = harness();
      jest.mocked(h.sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);

      await h.service.requestConsent();
      await loadInterstitial(h);
    });

    it("preloadInterstitial keeps one advertisement and does not load a second", async () => {
      const h = harness();
      await loadInterstitial(h);

      await h.service.preloadInterstitial();
      expect(h.sdk.createInterstitial).toHaveBeenCalledTimes(1);
    });

    it("showInterstitial returns unavailable when nothing is loaded and does not start waiting", async () => {
      const { sdk, service } = harness();

      await expect(service.showInterstitial()).resolves.toBe("unavailable");
      expect(sdk.requestConsentInfo).not.toHaveBeenCalled();
      expect(sdk.createInterstitial).not.toHaveBeenCalled();
    });

    it("showInterstitial returns unavailable without a unit id", async () => {
      const { sdk, service } = harness(NO_UNITS);

      await service.preloadInterstitial();
      await expect(service.showInterstitial()).resolves.toBe("unavailable");
      expect(sdk.createInterstitial).not.toHaveBeenCalled();
    });

    it("shows a loaded advertisement, resolves shown when it closes and loads the next one", async () => {
      const h = harness();
      await loadInterstitial(h);

      const shown = h.service.showInterstitial();
      await flush();
      expect(h.interstitials[0].show).toHaveBeenCalledTimes(1);
      h.interstitials[0].emit(AdEventType.CLOSED);
      await expect(shown).resolves.toBe("shown");

      await flush();
      expect(h.sdk.createInterstitial).toHaveBeenCalledTimes(2);
    });

    it("reports error when the loaded advertisement fails to show, and loads the next one", async () => {
      const h = harness();
      await loadInterstitial(h);
      jest.mocked(h.interstitials[0].show).mockRejectedValueOnce(new Error("expired"));

      await expect(h.service.showInterstitial()).resolves.toBe("error");
      await flush();
      expect(h.sdk.createInterstitial).toHaveBeenCalledTimes(2);
    });

    it("a load that fails leaves nothing to show", async () => {
      const h = harness();
      const preload = h.service.preloadInterstitial();
      for (let index = 0; index < 20 && h.interstitials.length === 0; index += 1) {
        await Promise.resolve();
      }
      h.interstitials[0].emit(AdEventType.ERROR);
      await preload;

      await expect(h.service.showInterstitial()).resolves.toBe("unavailable");
    });

    it("is requested non-personalized through the library", async () => {
      const ad = nativeAd();
      jest.mocked(InterstitialAd.createForAdRequest).mockReturnValue(ad as never);
      const service = createGoogleMobileAdsService(ALL_UNITS);

      const preload = service.preloadInterstitial();
      await flush(40);
      ad.emit(AdEventType.LOADED);
      await preload;

      expect(InterstitialAd.createForAdRequest).toHaveBeenCalledWith("interstitial-unit", {
        requestNonPersonalizedAdsOnly: true,
      });
    });
  });
});

/** Captures AppState listeners so a test can send the game to the back and
 *  bring it to the front again. */
function captureAppState() {
  const handlers: ((state: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    handlers.push(handler as (state: string) => void);
    return {
      remove: jest.fn(() => {
        const index = handlers.indexOf(handler as (state: string) => void);
        if (index >= 0) handlers.splice(index, 1);
      }),
    } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
  return (state: string) => [...handlers].forEach((handler) => handler(state));
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe("GoogleMobileAdsService playtest fixes (2027-01-01)", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  // F4: an early tap joined a preload that never shows the form, and lost the
  // continue when the preload ended with nothing.
  it("a tap that joins a preload ending empty starts one fresh load that asks the form", async () => {
    const { ads, sdk, service } = harness();
    const info = deferred<ConsentInfo>();
    jest.mocked(sdk.requestConsentInfo).mockReturnValue(info.promise);

    void service.preloadRewarded("rewarded_continue");
    await flush();
    let result: string | null = null;
    const shown = service.showRewarded("rewarded_continue").then((value) => {
      result = value;
    });
    await flush();
    info.resolve(FORM_NEEDED);
    await flush(100);
    await emitLoaded(ads);

    expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
    expect(sdk.createRewarded).toHaveBeenCalledTimes(1);
    ads[0].emit(RewardedAdEventType.EARNED_REWARD);
    ads[0].emit(AdEventType.CLOSED);
    await shown;
    expect(result).toBe("earned");
  });

  // F5: a reward advertisement that never reports closing locked the game.
  describe("a reward advertisement that never reports closing", () => {
    it("answers closed, with no reward, a moment after the game is back in front", async () => {
      jest.useFakeTimers();
      const setAppState = captureAppState();
      const { ads, service } = harness();
      let result: string | null = null;
      const shown = service.showRewarded("rewarded_freeze").then((value) => {
        result = value;
      });
      await emitLoaded(ads);
      setAppState("background");
      setAppState("active");
      jest.advanceTimersByTime(INTERSTITIAL_RETURN_GRACE_MS - 1);
      await flush();
      expect(result).toBeNull();
      jest.advanceTimersByTime(1);
      await flush();
      expect(result).toBe("closed");
      await shown;
    });

    it("still honours a genuine earned that came before the safety net", async () => {
      jest.useFakeTimers();
      const setAppState = captureAppState();
      const { ads, service } = harness();
      let result: string | null = null;
      const shown = service.showRewarded("rewarded_freeze").then((value) => {
        result = value;
      });
      await emitLoaded(ads);
      setAppState("background");
      ads[0].emit(RewardedAdEventType.EARNED_REWARD);
      setAppState("active");
      jest.advanceTimersByTime(INTERSTITIAL_RETURN_GRACE_MS);
      await flush();
      expect(result).toBe("earned");
      await shown;
    });

    it("never grants when the close comes late and nothing was earned", async () => {
      jest.useFakeTimers();
      const setAppState = captureAppState();
      const { ads, service } = harness();
      const shown = service.showRewarded("rewarded_freeze");
      await emitLoaded(ads);
      setAppState("background");
      setAppState("active");
      jest.advanceTimersByTime(INTERSTITIAL_RETURN_GRACE_MS);
      await flush();
      // A late earned after the answer changes nothing.
      ads[0].emit(RewardedAdEventType.EARNED_REWARD);
      ads[0].emit(AdEventType.CLOSED);
      await expect(shown).resolves.toBe("closed");
    });

    it("answers error when the advertisement never opens and the game stays in front", async () => {
      jest.useFakeTimers();
      captureAppState();
      const { ads, service } = harness();
      let result: string | null = null;
      const shown = service.showRewarded("rewarded_freeze").then((value) => {
        result = value;
      });
      await emitLoaded(ads);
      jest.mocked(ads[0].show).mockReturnValue(new Promise(() => {}));
      jest.advanceTimersByTime(60 * 60_000);
      await flush();
      expect(result).toBe("error");
      await shown;
    });
  });

  describe("consent and start that never answer", () => {
    it("a reward tap comes back when the consent information never arrives", async () => {
      jest.useFakeTimers();
      const { sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockReturnValue(new Promise(() => {}));
      let result: string | null = null;
      void service.showRewarded("rewarded_freeze").then((value) => {
        result = value;
      });
      jest.advanceTimersByTime(60_000);
      await flush();
      expect(result).toBe("error");
    });

    it("a reward tap comes back when the SDK never finishes starting", async () => {
      jest.useFakeTimers();
      const { sdk, service } = harness();
      jest.mocked(sdk.initialize).mockReturnValue(new Promise(() => {}));
      let result: string | null = null;
      void service.showRewarded("rewarded_freeze").then((value) => {
        result = value;
      });
      await flush();
      jest.advanceTimersByTime(60_000);
      await flush();
      expect(result).toBe("error");
    });

    it("leaving a run comes back when the consent form never answers", async () => {
      jest.useFakeTimers();
      const { sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);
      jest.mocked(sdk.showConsentForm).mockReturnValue(new Promise(() => {}));
      let done = false;
      void service.requestConsent().then(() => {
        done = true;
      });
      await flush();
      expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(10 * 60_000);
      await flush();
      expect(done).toBe(true);
    });
  });

  // F14: an advertisement loaded long ago was shown anyway.
  describe("an old loaded advertisement", () => {
    it("a reward advertisement loaded over 55 minutes ago is loaded again", async () => {
      jest.useFakeTimers({ now: Date.UTC(2027, 0, 1, 10) });
      const { ads, sdk, service } = harness();
      const preload = service.preloadRewarded("rewarded_continue");
      await emitLoaded(ads);
      await preload;

      jest.setSystemTime(Date.UTC(2027, 0, 1, 15));
      const shown = service.showRewarded("rewarded_continue");
      for (let index = 0; index < 40 && ads.length < 2; index += 1) await Promise.resolve();
      expect(sdk.createRewarded).toHaveBeenCalledTimes(2);
      expect(ads[0].show).not.toHaveBeenCalled();
      ads[1].emit(RewardedAdEventType.LOADED);
      await flush();
      expect(ads[1].show).toHaveBeenCalledTimes(1);
      ads[1].emit(AdEventType.CLOSED);
      await expect(shown).resolves.toBe("closed");
    });

    it("a reward advertisement is also reloaded when the clock went back since it loaded", async () => {
      jest.useFakeTimers({ now: Date.UTC(2027, 0, 1, 10) });
      const { ads, sdk, service } = harness();
      const preload = service.preloadRewarded("rewarded_freeze");
      await emitLoaded(ads);
      await preload;

      jest.setSystemTime(Date.UTC(2027, 0, 1, 9));
      void service.showRewarded("rewarded_freeze");
      for (let index = 0; index < 40 && ads.length < 2; index += 1) await Promise.resolve();
      expect(sdk.createRewarded).toHaveBeenCalledTimes(2);
    });

    it("an advertisement between runs loaded over 55 minutes ago is not shown, and loads again", async () => {
      jest.useFakeTimers({ now: Date.UTC(2027, 0, 1, 10) });
      const h = harness();
      await loadInterstitial(h);

      jest.setSystemTime(Date.UTC(2027, 0, 1, 11));
      await expect(h.service.showInterstitial()).resolves.toBe("unavailable");
      expect(h.interstitials[0].show).not.toHaveBeenCalled();
      await flush();
      expect(h.sdk.createInterstitial).toHaveBeenCalledTimes(2);
    });

    it("a young advertisement between runs is still shown", async () => {
      jest.useFakeTimers({ now: Date.UTC(2027, 0, 1, 10) });
      const h = harness();
      await loadInterstitial(h);
      jest.setSystemTime(Date.UTC(2027, 0, 1, 10, 50));
      const shown = h.service.showInterstitial();
      await flush();
      expect(h.interstitials[0].show).toHaveBeenCalledTimes(1);
      h.interstitials[0].emit(AdEventType.CLOSED);
      await expect(shown).resolves.toBe("shown");
    });
  });
});

describe("GoogleMobileAdsService device playtest items (2027-01-01)", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  // D1: CONTINUE held the panel for up to a minute when no advertisement came.
  describe("a tap waits a few seconds at most", () => {
    it("answers error within the tap's wait when the consent information never comes", async () => {
      jest.useFakeTimers();
      const { sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockReturnValue(new Promise(() => {}));
      let result: string | null = null;
      void service.showRewarded("rewarded_continue").then((value) => {
        result = value;
      });
      await flush();
      jest.advanceTimersByTime(REWARDED_TAP_WAIT_MS - 1);
      await flush();
      expect(result).toBeNull();
      jest.advanceTimersByTime(1);
      await flush();
      expect(result).toBe("error");
    });

    it("an advertisement that loads after the wait is not shown, and the next tap shows it at once", async () => {
      jest.useFakeTimers();
      const { ads, sdk, service } = harness();
      let first: string | null = null;
      void service.showRewarded("rewarded_continue").then((value) => {
        first = value;
      });
      await flush(100);
      expect(ads).toHaveLength(1);
      jest.advanceTimersByTime(REWARDED_TAP_WAIT_MS);
      await flush();
      expect(first).toBe("error");
      ads[0].emit(RewardedAdEventType.LOADED);
      await flush(50);
      expect(ads[0].show).not.toHaveBeenCalled();

      const again = service.showRewarded("rewarded_continue");
      await flush(50);
      expect(sdk.createRewarded).toHaveBeenCalledTimes(1);
      expect(ads[0].show).toHaveBeenCalledTimes(1);
      ads[0].emit(AdEventType.CLOSED);
      await expect(again).resolves.toBe("closed");
    });

    // Retest leftover R1: a load that takes longer than the tap's wait is
    // still shown when it was begun ahead of the tap (the screens now preload
    // as soon as the button that costs an advertisement can be seen).
    it("a preload begun ahead of the tap covers a load longer than the tap's wait", async () => {
      jest.useFakeTimers();
      const { ads, sdk, service } = harness();
      void service.preloadRewarded("rewarded_streak_restore");
      await flush(100);
      expect(ads).toHaveLength(1);
      jest.advanceTimersByTime(3_000);
      let result: string | null = null;
      void service
        .showRewarded("rewarded_streak_restore", { onEarned: () => {} })
        .then((value) => {
          result = value;
        });
      await flush();
      // Seven seconds after the preload began, four after the tap.
      jest.advanceTimersByTime(4_000);
      ads[0].emit(RewardedAdEventType.LOADED);
      await flush(50);
      expect(result).toBeNull();
      expect(sdk.createRewarded).toHaveBeenCalledTimes(1);
      expect(sdk.showConsentForm).not.toHaveBeenCalled();
      expect(ads[0].show).toHaveBeenCalledTimes(1);
      ads[0].emit(AdEventType.CLOSED);
      await flush();
      expect(result).toBe("closed");
    });

    // Retest leftover R2: the caller may give a waiting request up until the
    // advertisement is asked to show, and is told that moment.
    it("tells the caller just before it shows; never for a tap no longer wanted", async () => {
      jest.useFakeTimers();
      const { ads, service } = harness();
      const order: string[] = [];
      let wanted = true;
      void service.showRewarded("rewarded_continue", {
        stillWanted: () => wanted,
        onShowing: () => order.push("showing"),
      });
      await flush(100);
      (ads[0].show as jest.Mock).mockImplementation(() => {
        order.push("show");
        return Promise.resolve();
      });
      ads[0].emit(RewardedAdEventType.LOADED);
      await flush(50);
      expect(order).toEqual(["showing", "show"]);
      ads[0].emit(AdEventType.CLOSED);
      await flush();

      const onShowing = jest.fn();
      void service.showRewarded("rewarded_continue", { stillWanted: () => wanted, onShowing });
      await flush(100);
      wanted = false;
      ads[1].emit(RewardedAdEventType.LOADED);
      await flush(50);
      expect(onShowing).not.toHaveBeenCalled();
      expect(ads[1].show).not.toHaveBeenCalled();
    });

    it("the wait stops while the consent form is up", async () => {
      jest.useFakeTimers();
      const { ads, sdk, service } = harness();
      jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);
      const form = deferred<boolean>();
      jest.mocked(sdk.showConsentForm).mockReturnValue(form.promise);
      let result: string | null = null;
      void service.showRewarded("rewarded_continue").then((value) => {
        result = value;
      });
      await flush(50);
      expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(60_000);
      await flush();
      expect(result).toBeNull();
      form.resolve(true);
      await flush(100);
      expect(ads).toHaveLength(1);
      ads[0].emit(RewardedAdEventType.LOADED);
      await flush(50);
      expect(ads[0].show).toHaveBeenCalledTimes(1);
      ads[0].emit(AdEventType.CLOSED);
      await flush();
      expect(result).toBe("closed");
    });

    it("a tap the caller no longer wants is not shown and keeps the advertisement", async () => {
      const { ads, sdk, service } = harness();
      let wanted = true;
      const shown = service.showRewarded("rewarded_freeze", { stillWanted: () => wanted });
      await flush(100);
      wanted = false;
      ads[0].emit(RewardedAdEventType.LOADED);
      await expect(shown).resolves.toBe("unavailable");
      expect(ads[0].show).not.toHaveBeenCalled();
      const again = service.showRewarded("rewarded_freeze");
      await flush(50);
      expect(sdk.createRewarded).toHaveBeenCalledTimes(1);
      ads[0].emit(AdEventType.CLOSED);
      await expect(again).resolves.toBe("closed");
    });
  });

  // D3: the reward is told at Google's earned event, before the close.
  it("tells the caller at the earned event, once, before the close", async () => {
    const { ads, service } = harness();
    const earned = jest.fn();
    const shown = service.showRewarded("rewarded_continue", { onEarned: earned });
    await flush(100);
    ads[0].emit(RewardedAdEventType.LOADED);
    await flush(50);
    ads[0].emit(RewardedAdEventType.EARNED_REWARD);
    expect(earned).toHaveBeenCalledTimes(1);
    ads[0].emit(RewardedAdEventType.EARNED_REWARD);
    ads[0].emit(AdEventType.CLOSED);
    await expect(shown).resolves.toBe("earned");
    expect(earned).toHaveBeenCalledTimes(1);
  });

  it("never tells the caller earned without Google's earned event", async () => {
    const { ads, service } = harness();
    const earned = jest.fn();
    const shown = service.showRewarded("rewarded_continue", { onEarned: earned });
    await flush(100);
    ads[0].emit(RewardedAdEventType.LOADED);
    await flush(50);
    ads[0].emit(AdEventType.CLOSED);
    await expect(shown).resolves.toBe("closed");
    expect(earned).not.toHaveBeenCalled();
  });

  // D4 and the review's Important 1: the advertisement between runs.
  describe("the advertisement between runs", () => {
    it("tells the caller when it opens", async () => {
      const h = harness();
      await loadInterstitial(h);
      const opened = jest.fn();
      const shown = h.service.showInterstitial({ onOpened: opened });
      await flush();
      h.interstitials[0].emit(AdEventType.OPENED);
      expect(opened).toHaveBeenCalledTimes(1);
      h.interstitials[0].emit(AdEventType.CLOSED);
      await expect(shown).resolves.toBe("shown");
      expect(opened).toHaveBeenCalledTimes(1);
    });

    it("answers error when it never opens and the game stays in front", async () => {
      captureAppState();
      const h = harness();
      await loadInterstitial(h);
      jest.useFakeTimers();
      let result: string | null = null;
      void h.service.showInterstitial().then((value) => {
        result = value;
      });
      await flush();
      jest.advanceTimersByTime(FULL_SCREEN_AD_OPEN_LIMIT_MS);
      await flush();
      expect(result).toBe("error");
    });
  });
});

describe("GoogleMobileAdsService second review fixes (2027-01-01)", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  // I2: a tap that gave up must not start a second load nor hand its ad on twice.
  it("a tap that gave up starts no second load and never asks the form later", async () => {
    jest.useFakeTimers();
    const { ads, sdk, service } = harness();
    const info = deferred<ConsentInfo>();
    jest.mocked(sdk.requestConsentInfo).mockReturnValue(info.promise);
    void service.preloadRewarded("rewarded_continue");
    await flush();
    let result: string | null = null;
    void service.showRewarded("rewarded_continue").then((value) => {
      result = value;
    });
    await flush();
    jest.advanceTimersByTime(REWARDED_TAP_WAIT_MS);
    await flush();
    expect(result).toBe("error");
    // The consent information arrives after the tap gave up: the form is needed.
    info.resolve(FORM_NEEDED);
    await flush(100);
    expect(sdk.showConsentForm).not.toHaveBeenCalled();
    expect(ads).toHaveLength(0);
  });

  it("two taps waiting on one load: the one still wanted shows it, once", async () => {
    jest.useFakeTimers();
    const { ads, sdk, service } = harness();
    void service.showRewarded("rewarded_continue");
    await flush(100);
    expect(ads).toHaveLength(1);
    jest.advanceTimersByTime(REWARDED_TAP_WAIT_MS);
    await flush();
    // TRY AGAIN while the first load is still on its way: it joins it.
    const second = service.showRewarded("rewarded_continue");
    await flush(50);
    ads[0].emit(RewardedAdEventType.LOADED);
    await flush(50);
    expect(sdk.createRewarded).toHaveBeenCalledTimes(1);
    expect(ads[0].show).toHaveBeenCalledTimes(1);
    ads[0].emit(AdEventType.CLOSED);
    await expect(second).resolves.toBe("closed");
    // The next tap loads a new one: the shown one is never handed out again.
    void service.showRewarded("rewarded_continue");
    await flush(100);
    expect(sdk.createRewarded).toHaveBeenCalledTimes(2);
  });

  // I3: a load that is only slow is joined, not thrown away.
  it("TRY AGAIN during a slow load joins it instead of starting again", async () => {
    jest.useFakeTimers();
    const { ads, sdk, service } = harness();
    void service.showRewarded("rewarded_continue");
    await flush(100);
    jest.advanceTimersByTime(REWARDED_TAP_WAIT_MS + 500);
    await flush();
    void service.showRewarded("rewarded_continue");
    await flush(100);
    expect(sdk.createRewarded).toHaveBeenCalledTimes(1);
    ads[0].emit(RewardedAdEventType.LOADED);
    await flush(50);
    expect(ads[0].show).toHaveBeenCalledTimes(1);
  });

  // I4: a consent form call that never settles holds later requests once only.
  it("after a form that never answers, later requests do not wait for it again", async () => {
    jest.useFakeTimers();
    const { sdk, service } = harness();
    jest.mocked(sdk.requestConsentInfo).mockResolvedValue(FORM_NEEDED);
    jest.mocked(sdk.showConsentForm).mockReturnValue(new Promise(() => {}));
    let first = false;
    void service.requestConsent().then(() => {
      first = true;
    });
    await flush(50);
    jest.advanceTimersByTime(CONSENT_FORM_LIMIT_MS);
    await flush(50);
    expect(first).toBe(true);

    let second = false;
    void service.requestConsent().then(() => {
      second = true;
    });
    await flush(50);
    expect(second).toBe(true);
    let tap: string | null = null;
    void service.showRewarded("rewarded_freeze").then((value) => {
      tap = value;
    });
    await flush(50);
    jest.advanceTimersByTime(REWARDED_TAP_WAIT_MS);
    await flush(50);
    expect(tap).toBe("error");
    expect(sdk.showConsentForm).toHaveBeenCalledTimes(1);
  });
});

describe("GoogleMobileAdsService third review fixes (2027-01-01)", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("a tap's load that fails after the tap gave up does not stop the next tap loading", async () => {
    jest.useFakeTimers();
    const { ads, sdk, service } = harness();
    void service.showRewarded("rewarded_continue");
    await flush(100);
    jest.advanceTimersByTime(REWARDED_TAP_WAIT_MS);
    await flush();
    ads[0].emit(AdEventType.ERROR);
    await flush(50);
    void service.showRewarded("rewarded_continue");
    await flush(100);
    expect(sdk.createRewarded).toHaveBeenCalledTimes(2);
  });

  it("no consent form opens for a tap's own first load once the tap gave up", async () => {
    jest.useFakeTimers();
    const { sdk, service } = harness();
    const info = deferred<ConsentInfo>();
    jest.mocked(sdk.requestConsentInfo).mockReturnValue(info.promise);
    void service.showRewarded("rewarded_continue");
    await flush(50);
    jest.advanceTimersByTime(REWARDED_TAP_WAIT_MS);
    await flush();
    info.resolve(FORM_NEEDED);
    await flush(100);
    expect(sdk.showConsentForm).not.toHaveBeenCalled();
  });
});

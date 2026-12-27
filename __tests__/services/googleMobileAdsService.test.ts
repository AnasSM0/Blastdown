/* eslint-disable import/first */
jest.mock("react-native-google-mobile-ads", () => ({
  __esModule: true,
  default: () => ({ initialize: () => Promise.resolve() }),
  AdEventType: { CLOSED: "closed", ERROR: "error", LOADED: "loaded" },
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

import { CONSENT_INFO_WAIT_MS, INTERSTITIAL_RETURN_GRACE_MS } from "../../src/config/ads";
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

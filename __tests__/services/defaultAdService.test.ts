/* eslint-disable import/first */
const mockCreateGoogleMobileAdsService = jest.fn((..._args: unknown[]) => ({
  preloadRewarded: jest.fn(async () => {}),
  showRewarded: jest.fn(async () => "unavailable" as const),
  showPrivacyOptions: jest.fn(async () => "not-required" as const),
  requestConsent: jest.fn(async () => {}),
  preloadInterstitial: jest.fn(async () => {}),
  showInterstitial: jest.fn(async () => "unavailable" as const),
}));

const SAMPLE_REWARDED = "ca-app-pub-3940256099942544/5224354917";
const SAMPLE_INTERSTITIAL = "ca-app-pub-3940256099942544/1033173712";

jest.mock("react-native-google-mobile-ads", () => ({
  __esModule: true,
  default: () => ({ initialize: () => Promise.resolve() }),
  AdEventType: { CLOSED: "closed", ERROR: "error", LOADED: "loaded" },
  RewardedAdEventType: { EARNED_REWARD: "earned_reward", LOADED: "rewarded_loaded" },
  RewardedAd: { createForAdRequest: jest.fn() },
  TestIds: {
    REWARDED: "ca-app-pub-3940256099942544/5224354917",
    INTERSTITIAL: "ca-app-pub-3940256099942544/1033173712",
  },
}));

const mockExtra: { current: Record<string, unknown> } = { current: {} };
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra.current };
    },
  },
}));

const mockPlatform = { OS: "android" };
jest.mock("react-native", () => ({
  get Platform() {
    return mockPlatform;
  },
}));

jest.mock("../../src/services/ads/GoogleMobileAdsService", () => ({
  createGoogleMobileAdsService: mockCreateGoogleMobileAdsService,
}));

import { createDefaultAdService } from "../../src/services/ads/defaultAdService";

const GOOGLE_SAMPLE_PUBLISHER = "ca-app-pub-3940256099942544";

describe("default ad service", () => {
  beforeEach(() => {
    mockCreateGoogleMobileAdsService.mockClear();
    mockPlatform.OS = "android";
  });

  it("production selects the native service and preserves null unit IDs", async () => {
    mockExtra.current = {
      appEnv: "production",
      adMobRewardedUnitIds: {
        rewarded_freeze: null,
        rewarded_defuse: "defuse-unit",
        rewarded_continue: "continue-unit",
      },
      adMobInterstitialUnitId: "interstitial-unit",
    };
    const service = createDefaultAdService();

    expect(mockCreateGoogleMobileAdsService).toHaveBeenCalledWith({
      rewarded: {
        rewarded_freeze: null,
        rewarded_defuse: "defuse-unit",
        // No production unit for Undo yet: the paid undo is unavailable there.
        rewarded_undo: null,
        // Nor for the streak restore.
        rewarded_streak_restore: null,
        rewarded_continue: "continue-unit",
      },
      interstitial: "interstitial-unit",
    });
    await expect(service.showRewarded("rewarded_freeze")).resolves.toBe("unavailable");
  });

  it("production never receives a Google test id", () => {
    mockExtra.current = { appEnv: "production" };
    createDefaultAdService();

    expect(mockCreateGoogleMobileAdsService).toHaveBeenCalledTimes(1);
    const passed = JSON.stringify(mockCreateGoogleMobileAdsService.mock.calls[0]);
    expect(passed).not.toContain(GOOGLE_SAMPLE_PUBLISHER);
    expect(mockCreateGoogleMobileAdsService.mock.calls[0][0]).toEqual({
      rewarded: {
        rewarded_freeze: null,
        rewarded_defuse: null,
        rewarded_undo: null,
        rewarded_streak_restore: null,
        rewarded_continue: null,
      },
      interstitial: null,
    });
  });

  it("preview uses the Google service with the library's test ids", () => {
    mockExtra.current = {
      appEnv: "preview",
      // A preview build ignores any configured unit: only samples are used.
      adMobRewardedUnitIds: { rewarded_freeze: "real-looking-unit" },
    };
    createDefaultAdService();

    expect(mockCreateGoogleMobileAdsService).toHaveBeenCalledWith({
      rewarded: {
        rewarded_freeze: SAMPLE_REWARDED,
        rewarded_defuse: SAMPLE_REWARDED,
        rewarded_undo: SAMPLE_REWARDED,
        rewarded_streak_restore: SAMPLE_REWARDED,
        rewarded_continue: SAMPLE_REWARDED,
      },
      interstitial: SAMPLE_INTERSTITIAL,
    });
  });

  it("development uses the mock", async () => {
    mockExtra.current = { appEnv: "development" };
    const service = createDefaultAdService();

    expect(mockCreateGoogleMobileAdsService).not.toHaveBeenCalled();
    await expect(service.showRewarded("rewarded_freeze")).resolves.toBe("earned");
    await expect(service.showInterstitial()).resolves.toBe("shown");
  });

  it("a preview build on another platform uses the mock", async () => {
    mockExtra.current = { appEnv: "preview" };
    mockPlatform.OS = "web";
    const service = createDefaultAdService();

    expect(mockCreateGoogleMobileAdsService).not.toHaveBeenCalled();
    await expect(service.showRewarded("rewarded_freeze")).resolves.toBe("earned");
  });

  // Playtest finding F2 (2027-01-01): a release bundle whose environment name
  // is anything but production or preview must never get the stand-in service,
  // which answers "earned" with nothing shown.
  describe("a release bundle", () => {
    const globals = globalThis as { __DEV__?: boolean };
    let wasDev: boolean | undefined;
    beforeEach(() => {
      wasDev = globals.__DEV__;
      globals.__DEV__ = false;
    });
    afterEach(() => {
      globals.__DEV__ = wasDev;
    });

    it.each([undefined, "", "development", "prod", "Production", "production ", "staging"])(
      "with the environment name %p shows nothing and grants nothing",
      async (appEnv) => {
        mockExtra.current = appEnv === undefined ? {} : { appEnv };
        const service = createDefaultAdService();

        expect(mockCreateGoogleMobileAdsService).not.toHaveBeenCalled();
        for (const placement of [
          "rewarded_freeze",
          "rewarded_defuse",
          "rewarded_undo",
          "rewarded_streak_restore",
          "rewarded_continue",
        ] as const) {
          await expect(service.showRewarded(placement)).resolves.toBe("unavailable");
        }
        await expect(service.showInterstitial()).resolves.toBe("unavailable");
      },
    );

    it("still uses Google for production and preview", () => {
      mockExtra.current = { appEnv: "production" };
      createDefaultAdService();
      mockExtra.current = { appEnv: "preview" };
      createDefaultAdService();
      expect(mockCreateGoogleMobileAdsService).toHaveBeenCalledTimes(2);
    });
  });

  it("a production build on another platform shows no advertisement", async () => {
    mockExtra.current = { appEnv: "production" };
    mockPlatform.OS = "web";
    const service = createDefaultAdService();

    expect(mockCreateGoogleMobileAdsService).not.toHaveBeenCalled();
    await expect(service.showRewarded("rewarded_freeze")).resolves.toBe("unavailable");
    await expect(service.showInterstitial()).resolves.toBe("unavailable");
  });
});

import Constants from "expo-constants";
import { Platform } from "react-native";

import type { AdUnitIds, RewardedUnitIds } from "./GoogleMobileAdsService";
import { createMockAdService } from "./MockAdService";
import type { AdService, RewardedPlacement } from "./types";

const PLACEMENTS: readonly RewardedPlacement[] = [
  "rewarded_freeze",
  "rewarded_defuse",
  "rewarded_undo",
  "rewarded_streak_restore",
  "rewarded_continue",
];

/** The production units from `app.config.ts` `extra`. A placement whose unit
 *  was not set for the build is unavailable (the free undo still works). */
function readUnitIds(extra: Record<string, unknown>): AdUnitIds {
  const value = extra.adMobRewardedUnitIds;
  const candidate =
    value && typeof value === "object"
      ? (value as Partial<Record<RewardedPlacement, unknown>>)
      : {};
  const rewarded = Object.fromEntries(
    PLACEMENTS.map((placement) => {
      const unitId = candidate[placement];
      return [placement, typeof unitId === "string" ? unitId : null];
    }),
  ) as RewardedUnitIds;
  const interstitial = extra.adMobInterstitialUnitId;
  return { rewarded, interstitial: typeof interstitial === "string" ? interstitial : null };
}

/** Google's sample units, for test builds only. In a production bundle the
 *  library's sample table is replaced by an empty one (`metro.config.js`), and
 *  this is never called there. */
function sampleUnitIds(): AdUnitIds {
  const { TestIds } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("react-native-google-mobile-ads") as typeof import("react-native-google-mobile-ads");
  const rewarded = Object.fromEntries(
    PLACEMENTS.map((placement) => [placement, TestIds.REWARDED]),
  ) as RewardedUnitIds;
  return { rewarded, interstitial: TestIds.INTERSTITIAL };
}

function createUnavailableAdService(): AdService {
  return {
    async preloadRewarded() {},
    async showRewarded() {
      return "unavailable";
    },
    async showPrivacyOptions() {
      return "not-required";
    },
    async requestConsent() {},
    async preloadInterstitial() {},
    async showInterstitial() {
      return "unavailable";
    },
  };
}

function createGoogleService(unitIds: AdUnitIds): AdService {
  // Keep native module evaluation out of development/test provider trees while
  // retaining a static Metro-reachable module path.
  const googleMobileAds =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("./GoogleMobileAdsService") as typeof import("./GoogleMobileAdsService");
  return googleMobileAds.createGoogleMobileAdsService(unitIds);
}

/** Production uses the real native adapter with the configured units; test
 * builds (`preview`) use it with Google's sample units, so they show real
 * sample advertisements and Google's consent form. The deterministic mock,
 * which grants every reward, is kept for development bundles (`__DEV__`) and
 * other platforms (tests, tools). A release bundle for Android or iOS with any
 * other environment name, or none, gets no advertisements at all (playtest
 * finding F2); unsupported production platforms fail closed. */
export function createDefaultAdService(): AdService {
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;
  const nativePlatform = Platform.OS === "android" || Platform.OS === "ios";
  if (extra.appEnv === "production") {
    if (!nativePlatform) return createUnavailableAdService();
    return createGoogleService(readUnitIds(extra));
  }
  if (extra.appEnv === "preview" && nativePlatform) {
    return createGoogleService(sampleUnitIds());
  }
  if (__DEV__ || !nativePlatform) {
    return createMockAdService();
  }
  return createUnavailableAdService();
}

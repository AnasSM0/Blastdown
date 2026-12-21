import Constants from "expo-constants";
import { Platform } from "react-native";

import type { RewardedUnitIds } from "./GoogleMobileAdsService";
import { createMockAdService } from "./MockAdService";
import type { AdService, RewardedPlacement } from "./types";

const EMPTY_UNIT_IDS: RewardedUnitIds = {
  rewarded_freeze: null,
  rewarded_defuse: null,
  rewarded_undo: null,
  rewarded_streak_restore: null,
};

function readUnitIds(value: unknown): RewardedUnitIds {
  if (!value || typeof value !== "object") return EMPTY_UNIT_IDS;
  const candidate = value as Partial<Record<RewardedPlacement, unknown>>;
  return {
    rewarded_freeze:
      typeof candidate.rewarded_freeze === "string" ? candidate.rewarded_freeze : null,
    rewarded_defuse:
      typeof candidate.rewarded_defuse === "string" ? candidate.rewarded_defuse : null,
    // No production unit is configured for Undo yet, so a production build
    // reports the paid undo as unavailable (the free one still works).
    rewarded_undo: typeof candidate.rewarded_undo === "string" ? candidate.rewarded_undo : null,
    // Likewise no production unit for the streak restore: there it is unavailable.
    rewarded_streak_restore:
      typeof candidate.rewarded_streak_restore === "string"
        ? candidate.rewarded_streak_restore
        : null,
  };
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
  };
}

/** Selects the real native adapter only for production. Development and tests
 * keep their deterministic mock; unsupported production platforms fail closed. */
export function createDefaultAdService(): AdService {
  const extra = Constants.expoConfig?.extra;
  if (extra?.appEnv !== "production") return createMockAdService();
  if (Platform.OS !== "android" && Platform.OS !== "ios") {
    return createUnavailableAdService();
  }
  // Keep native module evaluation out of development/test provider trees while
  // retaining a static Metro-reachable production module path.
  const googleMobileAds =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("./GoogleMobileAdsService") as typeof import("./GoogleMobileAdsService");
  const { createGoogleMobileAdsService } = googleMobileAds;
  return createGoogleMobileAdsService(readUnitIds(extra.adMobRewardedUnitIds));
}

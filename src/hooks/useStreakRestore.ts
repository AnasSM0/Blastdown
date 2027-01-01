import { useCallback, useEffect, useRef, useState } from "react";

import type { StreakOffer } from "../domain/daily/streak";
import { useAdService } from "../services/ads/AdServiceProvider";
import { REWARD_PLACEMENTS } from "../services/ads/placements";
import type { RewardedResult } from "../services/ads/types";
import { useAnalytics } from "../services/analytics/AnalyticsServiceProvider";
import { rewardOutcome } from "../services/analytics/rewardOutcome";
import { useDaily } from "../state/DailyProvider";
import { useGameSession } from "../state/GameSessionProvider";
import { useRewardedAction } from "./useRewardedAction";

export type StreakRestore = {
  /** The streak a rewarded ad would restore, or null when none can be. */
  offer: StreakOffer | null;
  pending: boolean;
  /** "unavailable" and "error" leave the offer open. */
  lastOutcome: RewardedResult | null;
  /** Show the ad; on an earned reward, restore the offer seen now. Does
   *  nothing without an offer or while an ad is showing. */
  restore: () => void;
};

/**
 * Restore a broken streak after a rewarded ad. The reward contract holds:
 * nothing on close, unavailable, error or interruption, and at most one
 * restore per earned reward. The offer seen when the ad started is the one
 * honoured, even if its last day passes while the ad is on screen.
 */
export function useStreakRestore(): StreakRestore {
  const daily = useDaily();
  const { flushActiveRun } = useGameSession();
  const { track } = useAnalytics();
  const { run, pending } = useRewardedAction({ beforeShow: flushActiveRun });
  const [lastOutcome, setLastOutcome] = useState<RewardedResult | null>(null);
  const offer = daily.streak.restore;
  const adService = useAdService();

  // Its advertisement loads as soon as the offer can be seen, so the tap
  // usually finds it ready (retest leftover R1). A preload never asks the
  // consent form.
  const offerKey = offer ? `${offer.count}:${offer.lastDay}` : null;
  useEffect(() => {
    if (offerKey === null) return;
    void adService.preloadRewarded(REWARD_PLACEMENTS.streakRestore).catch(() => {});
  }, [adService, offerKey]);

  // The reward may arrive after a refresh; restore through the latest context.
  const restoreStreakRef = useRef(daily.restoreStreak);
  useEffect(() => {
    restoreStreakRef.current = daily.restoreStreak;
  });
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const restore = useCallback(() => {
    if (busyRef.current || offer === null) {
      return;
    }
    busyRef.current = true;
    const honour: StreakOffer = { count: offer.count, lastDay: offer.lastDay };
    void (async () => {
      try {
        const result = await run(REWARD_PLACEMENTS.streakRestore, {
          // Restored and saved at the earned event by the Daily, whether or not
          // the asking screen is still there (device playtest items D2, D3).
          apply: () => {
            void restoreStreakRef.current(honour);
            return true;
          },
        });
        track({ name: "streak_restore_result", outcome: rewardOutcome(result) });
        if (mountedRef.current) {
          setLastOutcome(result);
        }
      } finally {
        busyRef.current = false;
      }
    })();
  }, [offer, run, track]);

  return { offer, pending, lastOutcome, restore };
}

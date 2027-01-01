import { useCallback, useEffect, useRef } from "react";

import { afterBetweenRunsAd, afterRewardedAd, isBetweenRunsAdDue } from "../domain/adPace";
import { useAdService } from "../services/ads/AdServiceProvider";
import { useAnalytics } from "../services/analytics";
import { useAudioService } from "../services/audio/AudioServiceProvider";
import { reportCaught } from "../services/diagnostics/reportError";
import { useProfile } from "../state/ProfileProvider";

function safely(action: () => void): void {
  try {
    action();
  } catch {
    // Sound must never stop the player from leaving.
  }
}

/** Runs `next` after whatever is owed when the player leaves a finished normal
 *  run (stage 4a): Google's consent form the first time, then the advertisement
 *  between runs if the pace says one is due and one is loaded. `next` runs
 *  exactly once, also when anything fails.
 *
 *  `stillLeaving` is asked just before the advertisement would be requested:
 *  once the leaving screen is gone or the next run has begun, none is shown
 *  (playtest finding F10).
 *
 *  The caller makes sure the run has been counted first (`settleCurrentRun`),
 *  so the pace read here already includes it; it is read from the newest
 *  profile, not from the last render. Call sites: PLAY AGAIN on the run-end
 *  panel, PLAY AGAIN and HOME on the results screen. Never a Daily. */
export function useLeaveFinishedRun(): (next: () => void, stillLeaving?: () => boolean) => void {
  const ads = useAdService();
  const audio = useAudioService();
  const { readProfile, updateProfile } = useProfile();
  const { track } = useAnalytics();

  return useCallback(
    (next: () => void, stillLeaving: () => boolean = () => true) => {
      let done = false;
      const goOn = () => {
        if (done) return;
        done = true;
        next();
      };
      const leave = async () => {
        await ads.requestConsent();
        void ads.preloadInterstitial().catch(() => {});
        const profile = readProfile();
        if (!profile || !isBetweenRunsAdDue(profile, Date.now())) return;
        if (!stillLeaving()) return;
        safely(() => audio.suspend());
        // Counted when it opens, so a game that dies while it is on screen
        // still keeps the pace and the two-minute gap (device playtest item
        // D4). Once only; the close then moves the gap's start to its end.
        let counted = false;
        const count = () => {
          if (counted) return;
          counted = true;
          const openedAt = Date.now();
          void updateProfile((current) => ({
            ...current,
            ...afterBetweenRunsAd(current, openedAt),
          }));
          track({ name: "between_runs_ad" });
        };
        let shown = false;
        try {
          shown = (await ads.showInterstitial({ onOpened: count })) === "shown";
        } finally {
          safely(() => audio.resume());
        }
        if (shown) {
          if (counted) {
            const closedAt = Date.now();
            void updateProfile((current) => ({
              ...current,
              ...afterRewardedAd(current, closedAt),
            }));
          } else {
            count();
          }
        }
      };
      void leave()
        .catch((error: unknown) => reportCaught("reward", error, { phase: "between_runs_ad" }))
        .finally(goOn);
    },
    [ads, audio, readProfile, track, updateProfile],
  );
}

/** At app start, once a run has ever finished, loads the advertisement between
 *  runs so the first one due can be ready. It never asks the consent form here:
 *  without an answer already known, nothing is loaded until the player leaves a
 *  run (`AdService.preloadInterstitial`). */
export function useWarmBetweenRunsAd(): void {
  const ads = useAdService();
  const { profile, loaded } = useProfile();
  const finishedRuns = profile.finishedRuns;
  const warmedRef = useRef(false);
  useEffect(() => {
    if (!loaded || warmedRef.current || finishedRuns < 1) return;
    warmedRef.current = true;
    void ads.preloadInterstitial().catch(() => {});
  }, [ads, finishedRuns, loaded]);
}

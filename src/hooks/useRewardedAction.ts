import { useCallback, useEffect, useRef, useState } from "react";

import { useAdService, useOptionalRewardGate } from "../services/ads/AdServiceProvider";
import type { RewardedPlacement, RewardedResult } from "../services/ads/types";
import { afterRewardedAd } from "../domain/adPace";
import { reportCaught } from "../services/diagnostics/reportError";
import { useOptionalProfile } from "../state/ProfileProvider";

/** What an earned reward does. */
export type RewardHandlers = {
  /** Applies the reward to the state that owns it (the game controller, the
   *  Daily record) and saves it. Called exactly once, at Google's earned event
   *  (or, for a service that does not report it, when the result is
   *  `earned`), whether or not the asking screen is still there (device
   *  playtest items D2 and D3). It must check for itself that the reward still
   *  fits (the same run, still allowed). Returns whether it was applied. */
  apply: () => boolean;
  /** The sound, cue or notice of an applied reward: after the advertisement is
   *  over, and only while the asking screen is still there. */
  present?: () => void;
  /** Asked just before the advertisement would be shown; false keeps it from
   *  being shown (the player has left, or the reward no longer fits). */
  stillWanted?: () => boolean;
};

export type RewardedAction = {
  /** Show the rewarded ad for `placement`. Only a genuine earn applies the
   *  reward, exactly once. Returns the result so callers can branch their UI
   *  (retry on `error`, hide on `unavailable`, etc.). While any reward request
   *  is out, app-wide, a second call is ignored and resolves to `"error"`. A
   *  plain function is taken as `apply` and `present` together, called after
   *  the advertisement, while the screen is there (older callers and tests). */
  run: (
    placement: RewardedPlacement,
    reward: RewardHandlers | (() => void),
  ) => Promise<RewardedResult>;
  /** True while a reward request is outstanding anywhere in the app: screens
   *  lock conflicting input and their exits on this. */
  pending: boolean;
  /** The placement of this caller's request while it still waits for its
   *  advertisement (not yet being shown), or null. Only such a request can be
   *  given up. */
  waitingFor: RewardedPlacement | null;
  /** Gives up this caller's request while it still waits for its
   *  advertisement (retest leftover R2): it is no longer wanted, so nothing is
   *  shown and nothing granted; `afterShow` runs and the app-wide gate is
   *  released at once; `run` answers `unavailable`. Returns false, changing
   *  nothing, when there is no such request or its advertisement is already
   *  being shown. */
  giveUp: () => boolean;
};

export type RewardedActionOptions = {
  /** Optional critical persistence boundary. The game session supplies an
   * active-run flush so native ad UI never opens ahead of the latest snapshot. */
  beforeShow?: () => Promise<void>;
  /** Restore lifecycle resources after native rewarded UI resolves or throws. */
  afterShow?: () => void;
};

type WaitingRequest = { giveUp: () => boolean };

/** Wraps the injected `AdService` with the state-safety the run lifecycle
 *  needs: an app-wide single-flight gate (no overlapping or duplicate
 *  requests), and a once-only apply that never runs on cancel, failure or
 *  unavailable. It applies no game rules itself. */
export function useRewardedAction(options: RewardedActionOptions = {}): RewardedAction {
  const adService = useAdService();
  const gate = useOptionalRewardGate();
  const updateProfile = useOptionalProfile()?.updateProfile;
  const { afterShow, beforeShow } = options;
  // Without a provider gate (a component drawn alone), a gate of its own.
  const [localPending, setLocalPending] = useState(false);
  const localInFlightRef = useRef(false);
  // This caller's request while it still waits for its advertisement.
  const [waitingFor, setWaitingFor] = useState<RewardedPlacement | null>(null);
  const waitingRef = useRef<WaitingRequest | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const tryBegin = useCallback((): boolean => {
    if (gate) return gate.tryBegin();
    if (localInFlightRef.current) return false;
    localInFlightRef.current = true;
    setLocalPending(true);
    return true;
  }, [gate]);
  const end = useCallback((): void => {
    if (gate) {
      gate.end();
      return;
    }
    localInFlightRef.current = false;
    if (mountedRef.current) setLocalPending(false);
  }, [gate]);

  const run = useCallback(
    async (
      placement: RewardedPlacement,
      reward: RewardHandlers | (() => void),
    ): Promise<RewardedResult> => {
      if (!tryBegin()) {
        return "error";
      }
      const handlers: RewardHandlers =
        typeof reward === "function"
          ? {
              apply: () => true,
              present: reward,
            }
          : reward;
      let result: RewardedResult = "error";
      let restored = false;
      let tried = false;
      let applied = false;
      // Given up while waiting (`giveUp`); being shown once the adapter says
      // so; released once this request has handed the gate back. Each request
      // releases it at most once, so a late answer never ends the hold of a
      // request begun after it was given up.
      let givenUp = false;
      let showing = false;
      let released = false;
      const applyOnce = () => {
        if (tried) return;
        tried = true;
        try {
          applied = handlers.apply();
        } catch (error) {
          reportCaught("reward", error, { placement, phase: "apply" });
        }
      };
      // Starts the two-minute gap before the advertisement between runs.
      const startGap = () => {
        if (!updateProfile) return;
        const at = Date.now();
        void updateProfile((current) => ({ ...current, ...afterRewardedAd(current, at) }));
      };
      // Google's earned event: the gap starts, and is saved, now, so a game
      // that dies before the close still keeps it (retest leftover R4); then
      // the reward. The close moves the gap's start to its end.
      let gapStarted = false;
      const onEarned = () => {
        if (!gapStarted) {
          gapStarted = true;
          try {
            startGap();
          } catch (error) {
            reportCaught("reward", error, { placement, phase: "gap" });
          }
        }
        applyOnce();
      };
      const restoreAfterShow = () => {
        if (restored) return;
        restored = true;
        try {
          afterShow?.();
        } catch (error) {
          reportCaught("reward", error, { placement, phase: "after_show" });
        }
      };
      const request: WaitingRequest = {
        giveUp: () => {
          if (givenUp || showing || released) return false;
          givenUp = true;
          restoreAfterShow();
          release();
          answerGivenUp("unavailable");
          return true;
        },
      };
      const stopWaiting = () => {
        if (waitingRef.current !== request) return;
        waitingRef.current = null;
        if (mountedRef.current) setWaitingFor(null);
      };
      const release = () => {
        if (released) return;
        released = true;
        stopWaiting();
        end();
      };
      let answerGivenUp: (value: RewardedResult) => void = () => {};
      const answeredGivenUp = new Promise<RewardedResult>((resolve) => {
        answerGivenUp = resolve;
      });
      waitingRef.current = request;
      if (mountedRef.current) setWaitingFor(placement);

      const shown = (async (): Promise<RewardedResult> => {
        try {
          await beforeShow?.();
          // Given up while the run was being saved: nothing is asked for. The
          // save step may have silenced the game for the advertisement after
          // the give-up restored it, so it is restored once more (review of
          // the retest leftovers, Important 1).
          if (givenUp) {
            try {
              afterShow?.();
            } catch (error) {
              reportCaught("reward", error, { placement, phase: "after_show" });
            }
            return "unavailable";
          }
          result = await adService.showRewarded(placement, {
            onEarned,
            stillWanted: () => !givenUp && (handlers.stillWanted?.() ?? true),
            onShowing: () => {
              showing = true;
              stopWaiting();
            },
          });
          // Only a reward advertisement watched to the end (its reward earned)
          // starts the two-minute gap before the advertisement between runs;
          // one closed early changes nothing (owner decision of 2027-01-01,
          // "Only watched ads count"). An earned reward whose show then ended
          // in error was still watched.
          if (result === "earned" || tried) startGap();
          // One closed early used its advertisement up while the offer still
          // stands: the next loads now, for the next tap (retest leftover R1).
          // Never after a tap that found none: that tap's own load is left to
          // finish for the next. A preload never asks the consent form.
          if (result === "closed" && !tried && !givenUp) {
            void adService.preloadRewarded(placement).catch(() => {});
          }
          // A service that does not report the earned event: applied now.
          if (result === "earned") applyOnce();
          // The native overlay has closed. Restore feedback before presenting an
          // applied reward so its success cue is not dropped by the
          // interruption gate.
          restoreAfterShow();
          if (result === "earned" && applied && !givenUp && mountedRef.current) {
            handlers.present?.();
          }
        } catch (error) {
          // Ad SDK failure: treated as "error" (no reward), reported for
          // diagnostics. The placement id is a safe enumerated value.
          reportCaught("reward", error, { placement });
        } finally {
          restoreAfterShow();
          release();
        }
        return result;
      })();
      return Promise.race([shown, answeredGivenUp]);
    },
    [adService, afterShow, beforeShow, end, tryBegin, updateProfile],
  );

  const giveUp = useCallback((): boolean => waitingRef.current?.giveUp() ?? false, []);

  return { run, pending: gate ? gate.pending : localPending, waitingFor, giveUp };
}

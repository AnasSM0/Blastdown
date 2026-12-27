/** The complete approved rewarded-placement catalog. */
export type RewardedPlacement =
  | "rewarded_freeze"
  | "rewarded_defuse"
  | "rewarded_undo"
  | "rewarded_streak_restore"
  | "rewarded_continue";

/** Result of showing a rewarded ad (docs/ARCHITECTURE.md "Service adapters").
 *  Only `earned` may mutate game state; the other three are the cancel/failure/
 *  unavailable branches the run lifecycle must handle without changing state. */
export type RewardedResult = "earned" | "closed" | "unavailable" | "error";

/** Result of showing the advertisement between runs (stage 4a). Nothing in the
 *  game depends on it except the pace: only `shown` is recorded. */
export type InterstitialResult = "shown" | "unavailable" | "error";

/** Result of asking the SDK-owned consent layer to reopen privacy choices. */
export type PrivacyOptionsResult = "shown" | "not-required" | "error";

/** The seam every ad-dependent flow talks to. `MockAdService` backs
 *  development and tests; Google Mobile Ads backs production native builds.
 *  Nothing in `src/domain` may import this — rewards are applied by calling
 *  the pure domain APIs only after `earned`. */
export interface AdService {
  preloadRewarded(placement: RewardedPlacement): Promise<void>;
  showRewarded(placement: RewardedPlacement): Promise<RewardedResult>;
  showPrivacyOptions(): Promise<PrivacyOptionsResult>;
  /** Asks Google's consent form if one is needed and resolves when it is
   *  answered. Never rejects. The form is asked at most once per app session;
   *  if Google's consent information is slow, this stops waiting after
   *  `CONSENT_INFO_WAIT_MS` and the form waits for the next call. */
  requestConsent(): Promise<void>;
  /** Loads the advertisement between runs. Never shows the consent form and
   *  loads nothing until the consent answer is known in this session. */
  preloadInterstitial(): Promise<void>;
  /** Shows it only if already loaded; never waits for a load. */
  showInterstitial(): Promise<InterstitialResult>;
}

import type {
  AdService,
  InterstitialResult,
  InterstitialShowOptions,
  RewardedPlacement,
  RewardedResult,
  RewardedShowOptions,
} from "./types";

/** Per-placement scripted outcomes for the mock. A single result repeats for
 *  every show; an array is consumed one entry per show (the last entry repeats
 *  once exhausted) so a test can, e.g., fail once then earn. */
export type MockRewardedScript = Partial<
  Record<RewardedPlacement, RewardedResult | RewardedResult[]>
>;

export type MockAdServiceConfig = {
  /** Default result for any placement without a script entry. */
  defaultRewarded?: RewardedResult;
  rewarded?: MockRewardedScript;
  /** Result of every `showInterstitial`; `shown` by default. */
  interstitial?: InterstitialResult;
};

/** In-memory `AdService` for development and tests. Deterministic: no timers,
 *  no randomness, no network. Resolves `earned` by default so the happy path
 *  works out of the box; tests inject a config to exercise the cancel/failure/
 *  unavailable branches. Records every show for assertion. */
export function createMockAdService(config: MockAdServiceConfig = {}): AdService & {
  /** Placements shown so far, in call order — for test assertions. */
  readonly shown: RewardedPlacement[];
  /** Advertisements between runs shown so far. */
  readonly shownInterstitials: number;
} {
  const defaultRewarded = config.defaultRewarded ?? "earned";
  const shown: RewardedPlacement[] = [];
  // Working copies of any array scripts, consumed as shows happen.
  const queues = new Map<RewardedPlacement, RewardedResult[]>();
  for (const [placement, outcome] of Object.entries(config.rewarded ?? {})) {
    if (Array.isArray(outcome)) {
      queues.set(placement as RewardedPlacement, [...outcome]);
    }
  }

  function nextRewarded(placement: RewardedPlacement): RewardedResult {
    const queue = queues.get(placement);
    if (queue && queue.length > 0) {
      // Keep the final scripted entry once the queue would empty.
      return queue.length === 1 ? queue[0] : (queue.shift() as RewardedResult);
    }
    const scripted = config.rewarded?.[placement];
    if (typeof scripted === "string") {
      return scripted;
    }
    return defaultRewarded;
  }

  const interstitial = config.interstitial ?? "shown";
  let shownInterstitials = 0;

  return {
    shown,
    get shownInterstitials() {
      return shownInterstitials;
    },
    async preloadRewarded() {
      // No-op: the mock is always "loaded".
    },
    async showRewarded(
      placement: RewardedPlacement,
      options: RewardedShowOptions = {},
    ): Promise<RewardedResult> {
      if (options.stillWanted && !options.stillWanted()) return "unavailable";
      options.onShowing?.();
      shown.push(placement);
      const result = nextRewarded(placement);
      // As Google does: the reward is reported before the advertisement closes.
      if (result === "earned") options.onEarned?.();
      return result;
    },
    async showPrivacyOptions() {
      return "not-required";
    },
    async requestConsent() {
      // No consent form in the stand-in.
    },
    async preloadInterstitial() {
      // No-op: the mock is always "loaded".
    },
    async showInterstitial(options: InterstitialShowOptions = {}): Promise<InterstitialResult> {
      if (interstitial === "shown") {
        shownInterstitials += 1;
        options.onOpened?.();
      }
      return interstitial;
    },
  };
}

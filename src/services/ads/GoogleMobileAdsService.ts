import mobileAds, {
  AdEventType,
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  AdsConsentStatus,
  InterstitialAd,
  RewardedAd,
  RewardedAdEventType,
} from "react-native-google-mobile-ads";

import { AppState } from "react-native";

import {
  ADS_START_LIMIT_MS,
  CONSENT_FORM_LIMIT_MS,
  CONSENT_INFO_LIMIT_MS,
  CONSENT_INFO_WAIT_MS,
  INTERSTITIAL_RETURN_GRACE_MS,
  LOADED_AD_MAX_AGE_MS,
  REWARDED_OPEN_LIMIT_MS,
} from "../../config/ads";
import type {
  AdService,
  InterstitialResult,
  PrivacyOptionsResult,
  RewardedPlacement,
  RewardedResult,
} from "./types";

export type RewardedUnitIds = Readonly<Record<RewardedPlacement, string | null>>;

/** The units one build uses. A missing unit makes that advertisement
 *  unavailable; it is never replaced by a Google test id here. */
export type AdUnitIds = Readonly<{
  rewarded: RewardedUnitIds;
  interstitial: string | null;
}>;

type AdEvent = AdEventType | RewardedAdEventType;

export type NativeRewardedAd = {
  addAdEventsListener(listener: (event: { type: AdEvent }) => void): () => void;
  load(): void;
  removeAllListeners(): void;
  show(): Promise<void>;
};

export type NativeInterstitialAd = NativeRewardedAd;

/** What Google's consent information says, without showing anything. */
export type ConsentInfo = Readonly<{
  canRequestAds: boolean;
  /** The player has not answered yet and a form is ready to ask them. */
  formRequired: boolean;
}>;

export type GoogleMobileAdsSdk = {
  /** Refreshes the consent information. Never shows a form. */
  requestConsentInfo(): Promise<ConsentInfo>;
  /** Shows the consent form if it is still needed; resolves with whether ads
   *  may be requested once it is answered. */
  showConsentForm(): Promise<boolean>;
  initialize(): Promise<void>;
  createRewarded(adUnitId: string): NativeRewardedAd;
  createInterstitial(adUnitId: string): NativeInterstitialAd;
  showPrivacyOptions(): Promise<PrivacyOptionsResult>;
};

const LOAD_TIMEOUT_MS = 30_000;

const nativeSdk: GoogleMobileAdsSdk = {
  // UMP remains authoritative for consent state. No BlastDown preference or
  // made-up GDPR flag is persisted alongside it.
  async requestConsentInfo() {
    const info = await AdsConsent.requestInfoUpdate();
    return {
      canRequestAds: info.canRequestAds,
      formRequired:
        info.isConsentFormAvailable &&
        (info.status === AdsConsentStatus.REQUIRED || info.status === AdsConsentStatus.UNKNOWN),
    };
  },
  async showConsentForm() {
    const info = await AdsConsent.loadAndShowConsentFormIfRequired();
    return info.canRequestAds;
  },
  async initialize() {
    await mobileAds().initialize();
  },
  createRewarded(adUnitId) {
    return RewardedAd.createForAdRequest(adUnitId, {
      // Request the least-personalized inventory supported by this adapter.
      requestNonPersonalizedAdsOnly: true,
    });
  },
  createInterstitial(adUnitId) {
    return InterstitialAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: true,
    });
  },
  async showPrivacyOptions() {
    try {
      const info = await AdsConsent.requestInfoUpdate();
      if (
        info.privacyOptionsRequirementStatus !== AdsConsentPrivacyOptionsRequirementStatus.REQUIRED
      ) {
        return "not-required";
      }
      await AdsConsent.showPrivacyOptionsForm();
      return "shown";
    } catch {
      return "error";
    }
  },
};

/** Resolves with `promise`, or with null once `ms` have passed; with `ms` 0,
 *  at once unless `promise` has already settled. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  if (ms <= 0) return Promise.race([promise, Promise.resolve(null)]);
  return new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

/** A loaded advertisement and the moment it loaded. */
type LoadedAd = Readonly<{ ad: NativeRewardedAd; loadedAt: number }>;

/** Whether a loaded advertisement is too old to show (playtest finding F14). A
 *  clock set back since it loaded makes its age negative: also too old, or
 *  it would be kept for ever. */
function isStale(loaded: LoadedAd): boolean {
  const age = Date.now() - loaded.loadedAt;
  return age < 0 || age > LOADED_AD_MAX_AGE_MS;
}

/** Loads one native advertisement; resolves with it once loaded, or null on an
 *  error, a throw or after `LOAD_TIMEOUT_MS`. */
function loadAd(ad: NativeRewardedAd, loadedEvent: AdEvent): Promise<LoadedAd | null> {
  return new Promise<LoadedAd | null>((resolve) => {
    let settled = false;
    let unsubscribe = () => {};
    const finish = (value: LoadedAd | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      unsubscribe();
      resolve(value);
    };
    const timeout = setTimeout(() => finish(null), LOAD_TIMEOUT_MS);
    unsubscribe = ad.addAdEventsListener(({ type }) => {
      if (type === loadedEvent) finish({ ad, loadedAt: Date.now() });
      if (type === AdEventType.ERROR) finish(null);
    });
    try {
      ad.load();
    } catch {
      finish(null);
    }
  });
}

/** Native adapter. Missing unit IDs are deliberately represented as
 * unavailable inventory, never as Google test IDs and never as an earned
 * result. Instances are bounded to one pending load per approved placement
 * and one advertisement between runs.
 *
 * Consent: an answer is remembered for the app session, a failure is not, so
 * the next request asks again. A reward advertisement waits for the consent
 * information and the form, as before. Leaving a finished run waits at most
 * `CONSENT_INFO_WAIT_MS` for the information, once a session: after one such
 * wait runs out it no longer waits for the information, only uses it once it
 * has arrived. The form, once shown, is waited for: the player is answering it.
 * Preloading (a reward advertisement or the one between runs) never shows the
 * form. */
export function createGoogleMobileAdsService(
  unitIds: AdUnitIds,
  sdk: GoogleMobileAdsSdk = nativeSdk,
): AdService {
  // One load per placement. `askForm` tells a tap's load from a preload's.
  const pendingLoads = new Map<
    RewardedPlacement,
    { promise: Promise<LoadedAd | null>; askForm: boolean }
  >();
  // Reset by `showPrivacyOptions`; late answers from before it are dropped.
  let generation = 0;
  let consentAnswer: boolean | null = null;
  let infoRequest: Promise<ConsentInfo | null> | null = null;
  let formRequest: Promise<boolean | null> | null = null;
  // Set once a wait for the consent information ran out this session.
  let infoWaitSpent = false;
  let initialization: Promise<boolean> | null = null;
  let interstitialLoad: Promise<LoadedAd | null> | null = null;
  let loadedInterstitial: LoadedAd | null = null;

  /** Calls `ask` safely: a throw, a rejection or no answer within `limitMs`
   *  gives null (playtest finding F5). An answer that comes after the limit
   *  still reaches `onAnswer`. */
  function limited<T>(ask: () => Promise<T>, limitMs: number, onAnswer: (value: T) => void) {
    let asked: Promise<T>;
    try {
      asked = ask();
    } catch (error) {
      asked = Promise.reject(error);
    }
    const answered = asked.then(
      (value) => {
        onAnswer(value);
        return value;
      },
      () => null,
    );
    return within(answered, limitMs);
  }

  function consentInfo(): Promise<ConsentInfo | null> {
    if (infoRequest) return infoRequest;
    const asked = generation;
    const request = limited(
      () => sdk.requestConsentInfo(),
      CONSENT_INFO_LIMIT_MS,
      (info) => {
        if (asked === generation && !info.formRequired) consentAnswer ??= info.canRequestAds;
      },
    ).then((info) => {
      // A failure, or no answer in time, is not remembered: the next request
      // asks again.
      if (info === null && asked === generation && infoRequest === request) infoRequest = null;
      return info;
    });
    infoRequest = request;
    return request;
  }

  function consentForm(): Promise<boolean | null> {
    if (formRequest) return formRequest;
    const asked = generation;
    const request = limited(
      () => sdk.showConsentForm(),
      CONSENT_FORM_LIMIT_MS,
      (canRequestAds) => {
        if (asked === generation) consentAnswer = canRequestAds;
      },
    ).then((canRequestAds) => {
      if (canRequestAds === null && asked === generation && formRequest === request) {
        formRequest = null;
      }
      return canRequestAds;
    });
    formRequest = request;
    return request;
  }

  /** The consent answer, asking the form if needed. Null: not known yet. */
  async function gatherConsent(infoWaitMs?: number): Promise<boolean | null> {
    if (consentAnswer !== null) return consentAnswer;
    const pending = consentInfo();
    let info: ConsentInfo | null;
    if (infoWaitMs === undefined) {
      info = await pending;
    } else {
      info = await within(pending, infoWaitSpent ? 0 : infoWaitMs);
      if (!info) infoWaitSpent = true;
    }
    if (!info) return null;
    if (consentAnswer !== null) return consentAnswer;
    if (!info.formRequired) return info.canRequestAds;
    return consentForm();
  }

  /** The consent answer without ever showing the form. */
  async function knownConsent(): Promise<boolean> {
    if (consentAnswer !== null) return consentAnswer;
    const info = await consentInfo();
    return consentAnswer ?? (info !== null && !info.formRequired && info.canRequestAds);
  }

  function initialize(): Promise<boolean> {
    if (initialization) return initialization;
    const request = limited(
      () => sdk.initialize().then(() => true),
      ADS_START_LIMIT_MS,
      () => {},
    ).then((started) => {
      if (started === true) return true;
      if (initialization === request) initialization = null;
      return false;
    });
    initialization = request;
    return request;
  }

  async function prepareForAds(consent: Promise<boolean | null>): Promise<boolean> {
    if ((await consent) !== true) return false;
    return initialize();
  }

  /** One load per placement. `askForm: false` (a preload) never shows the
   *  consent form, and a load that ends with nothing is forgotten, so the tap
   *  that follows asks for consent and loads again. */
  function beginLoad(
    placement: RewardedPlacement,
    askForm = true,
  ): { promise: Promise<LoadedAd | null>; askForm: boolean } {
    const existing = pendingLoads.get(placement);
    if (existing) return existing;
    const unitId = unitIds.rewarded[placement];
    if (!unitId) return { promise: Promise.resolve(null), askForm };

    const consent = askForm ? gatherConsent() : knownConsent();
    const promise: Promise<LoadedAd | null> = prepareForAds(consent)
      .then((canRequestAds) =>
        canRequestAds ? loadAd(sdk.createRewarded(unitId), RewardedAdEventType.LOADED) : null,
      )
      .catch(() => null)
      .then((loaded) => {
        if (!loaded && !askForm && pendingLoads.get(placement) === entry) {
          pendingLoads.delete(placement);
        }
        return loaded;
      });
    const entry = { promise, askForm };
    pendingLoads.set(placement, entry);
    return entry;
  }

  /** Forget `entry` if it is still the placement's load. */
  function forgetLoad(
    placement: RewardedPlacement,
    entry: { promise: Promise<LoadedAd | null> },
  ): void {
    if (pendingLoads.get(placement) === entry) pendingLoads.delete(placement);
  }

  /** The advertisement a tap shows: the one loading or loaded, or a fresh load.
   *  A preload that ended with nothing (it may not ask the consent form) and
   *  an advertisement too old to show are each followed by one fresh load that
   *  may ask the form (playtest findings F4 and F14). */
  async function adForTap(placement: RewardedPlacement): Promise<NativeRewardedAd | null> {
    let entry = beginLoad(placement);
    let loaded = await entry.promise;
    forgetLoad(placement, entry);
    const joinedPreload = !entry.askForm;
    if (loaded && isStale(loaded)) {
      loaded.ad.removeAllListeners();
      loaded = null;
    } else if (loaded || !joinedPreload) {
      return loaded?.ad ?? null;
    }
    entry = beginLoad(placement);
    loaded = await entry.promise;
    forgetLoad(placement, entry);
    return loaded?.ad ?? null;
  }

  async function loadInterstitial(): Promise<void> {
    const unitId = unitIds.interstitial;
    if (loadedInterstitial && isStale(loadedInterstitial)) {
      loadedInterstitial.ad.removeAllListeners();
      loadedInterstitial = null;
    }
    if (!unitId || loadedInterstitial) return;
    if (!interstitialLoad) {
      const request = prepareForAds(knownConsent())
        .then((canRequestAds) =>
          canRequestAds ? loadAd(sdk.createInterstitial(unitId), AdEventType.LOADED) : null,
        )
        .catch(() => null)
        .then((loaded) => {
          if (interstitialLoad === request) {
            interstitialLoad = null;
            loadedInterstitial = loaded;
          }
          return loaded;
        });
      interstitialLoad = request;
    }
    await interstitialLoad;
  }

  return {
    async preloadRewarded(placement) {
      if (!unitIds.rewarded[placement]) return;
      const entry = beginLoad(placement, false);
      const loaded = await entry.promise;
      // An old one is replaced now, so the tap finds a fresh one.
      if (loaded && isStale(loaded)) {
        forgetLoad(placement, entry);
        loaded.ad.removeAllListeners();
        await beginLoad(placement, false).promise;
      }
    },

    async showRewarded(placement): Promise<RewardedResult> {
      if (!unitIds.rewarded[placement]) return "unavailable";
      const ad = await adForTap(placement);
      if (!ad) return "error";

      return new Promise<RewardedResult>((resolve) => {
        let earned = false;
        let settled = false;
        let unsubscribe = () => {};
        let grace: ReturnType<typeof setTimeout> | null = null;
        // Safety nets (playtest finding F5). If the close is never reported,
        // the advertisement is taken as closed a moment after the game is back
        // in front: a reward earned before then is still given, never one
        // that was not. If it never opens while the game stays in front, it is
        // taken as failed.
        let opening: ReturnType<typeof setTimeout> | null = setTimeout(
          () => finish("error"),
          REWARDED_OPEN_LIMIT_MS,
        );
        const opened = () => {
          if (opening) clearTimeout(opening);
          opening = null;
        };
        const appState: { remove(): void } | undefined = AppState.addEventListener(
          "change",
          (state) => {
            if (grace) clearTimeout(grace);
            grace = null;
            if (state === "active") {
              if (!opening) {
                grace = setTimeout(
                  () => finish(earned ? "earned" : "closed"),
                  INTERSTITIAL_RETURN_GRACE_MS,
                );
              }
            } else {
              opened();
            }
          },
        );
        const finish = (result: RewardedResult) => {
          if (settled) return;
          settled = true;
          opened();
          if (grace) clearTimeout(grace);
          // Optional: some test doubles of AppState return no subscription.
          appState?.remove();
          unsubscribe();
          ad.removeAllListeners();
          resolve(result);
        };
        unsubscribe = ad.addAdEventsListener(({ type }) => {
          if (type === AdEventType.OPENED) opened();
          if (type === RewardedAdEventType.EARNED_REWARD) earned = true;
          if (type === AdEventType.CLOSED) finish(earned ? "earned" : "closed");
          if (type === AdEventType.ERROR) finish("error");
        });
        try {
          void ad.show().catch(() => finish("error"));
        } catch {
          finish("error");
        }
      });
    },

    async showPrivacyOptions() {
      const result = await sdk.showPrivacyOptions();
      // The next ad request must re-check UMP after a choice changes.
      generation += 1;
      consentAnswer = null;
      infoRequest = null;
      formRequest = null;
      initialization = null;
      pendingLoads.clear();
      interstitialLoad = null;
      loadedInterstitial = null;
      return result;
    },

    async requestConsent() {
      try {
        await gatherConsent(CONSENT_INFO_WAIT_MS);
      } catch {
        // Never rejects: leaving a run carries on without an advertisement.
      }
    },

    async preloadInterstitial() {
      try {
        await loadInterstitial();
      } catch {
        // A failed load leaves nothing to show; the next leave tries again.
      }
    },

    async showInterstitial(): Promise<InterstitialResult> {
      const loaded = loadedInterstitial;
      if (!unitIds.interstitial || !loaded) return "unavailable";
      loadedInterstitial = null;
      if (isStale(loaded)) {
        // Too old to show (playtest finding F14): none this time, and a fresh
        // one loads in the background for a later leave.
        loaded.ad.removeAllListeners();
        void loadInterstitial().catch(() => {});
        return "unavailable";
      }
      const ad = loaded.ad;

      const result = await new Promise<InterstitialResult>((resolve) => {
        let settled = false;
        let unsubscribe = () => {};
        let grace: ReturnType<typeof setTimeout> | null = null;
        // A safety net: if the close is never reported, the advertisement is
        // taken as closed a moment after the game is back in front.
        const appState: { remove(): void } | undefined = AppState.addEventListener(
          "change",
          (state) => {
            if (grace) clearTimeout(grace);
            grace =
              state === "active"
                ? setTimeout(() => finish("shown"), INTERSTITIAL_RETURN_GRACE_MS)
                : null;
          },
        );
        const finish = (value: InterstitialResult) => {
          if (settled) return;
          settled = true;
          if (grace) clearTimeout(grace);
          // Optional: some test doubles of AppState return no subscription.
          appState?.remove();
          unsubscribe();
          ad.removeAllListeners();
          resolve(value);
        };
        unsubscribe = ad.addAdEventsListener(({ type }) => {
          if (type === AdEventType.CLOSED) finish("shown");
          if (type === AdEventType.ERROR) finish("error");
        });
        try {
          void ad.show().catch(() => finish("error"));
        } catch {
          finish("error");
        }
      });
      // The next one loads in the background, ready for a later leave.
      void loadInterstitial().catch(() => {});
      return result;
    },
  };
}

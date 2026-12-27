import { act, waitFor } from "@testing-library/react-native";

import { addDays } from "../../src/domain/daily/dailyDate";
import { streakAfterFinish } from "../../src/domain/daily/streak";
import { useStreakRestore } from "../../src/hooks/useStreakRestore";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import { REWARD_PLACEMENTS } from "../../src/services/ads/placements";
import type { AdService, RewardedPlacement, RewardedResult } from "../../src/services/ads/types";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { defaultDaily } from "../../src/services/storage/schemas";
import {
  HOUR,
  fakeClock,
  makeHarness,
  mountDailyWith,
  savedDaily,
  type Harness,
} from "../fixtures/daily/dailyHarness";

const D = "2026-12-10";
const DAY = 24 * HOUR;
const D_NOON = Date.UTC(2026, 11, 10, 12, 0);

/** A record whose streak of 12 ended on `D`, read on `D + days`. */
function harnessOn(days: number, ads: AdService = createMockAdService()): Harness {
  const harness = makeHarness({
    clock: fakeClock({ wallMs: D_NOON + days * DAY, uptimeMs: HOUR + days * DAY }),
    ads,
  });
  harness.storage.seed(
    STORAGE_KEYS.daily,
    JSON.stringify({
      ...defaultDaily(),
      results: { [D]: { score: 3000, stars: 2, finished: true, allPlaced: true } },
      streak: { count: 12, lastFinishedDate: D, longest: 12, bridgedThrough: null, held: null },
    }),
  );
  return harness;
}

/** An ad service whose show resolves only when the test says. */
function deferredAds() {
  const shown: RewardedPlacement[] = [];
  let resolve: (result: RewardedResult) => void = () => undefined;
  const service: AdService = {
    async preloadRewarded() {},
    showRewarded(placement) {
      shown.push(placement);
      return new Promise<RewardedResult>((done) => {
        resolve = done;
      });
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
  return { service, shown, finish: (result: RewardedResult) => resolve(result) };
}

async function mountRestore(harness: Harness) {
  const mounted = await mountDailyWith(harness, useStreakRestore);
  await waitFor(() => expect(mounted.result.current.daily.today).not.toBeNull());
  return mounted;
}

describe("useStreakRestore", () => {
  it("restores the streak on an earned reward, as in the Restore then play row", async () => {
    const ads = createMockAdService({ rewarded: { rewarded_streak_restore: "earned" } });
    const harness = harnessOn(2, ads);
    const mounted = await mountRestore(harness);
    expect(mounted.result.current.extra.offer).toEqual({ count: 12, lastDay: addDays(D, 3) });
    expect(harness.analytics.count("streak_restore_offer")).toBe(1);

    await act(async () => {
      mounted.result.current.extra.restore();
    });
    await waitFor(() => expect(mounted.result.current.extra.pending).toBe(false));

    expect(ads.shown).toEqual([REWARD_PLACEMENTS.streakRestore]);
    expect(mounted.result.current.extra.lastOutcome).toBe("earned");
    expect(mounted.result.current.extra.offer).toBeNull();
    expect(mounted.result.current.daily.streak.current).toBe(12);
    const record = savedDaily(harness.storage);
    expect(streakAfterFinish(record.streak, addDays(D, 2)).streak.count).toBe(13);
    expect(harness.analytics.byName("streak_restore_result")).toEqual([
      { name: "streak_restore_result", outcome: "earned" },
    ]);
  });

  it.each([
    ["closed", "closed"],
    ["unavailable", "unavailable"],
    ["error", "failed"],
  ] as const)("a %s ad leaves the record untouched and the offer open", async (result, outcome) => {
    const ads = createMockAdService({ rewarded: { rewarded_streak_restore: result } });
    const harness = harnessOn(2, ads);
    const mounted = await mountRestore(harness);
    const before = harness.storage.store.get(STORAGE_KEYS.daily);

    await act(async () => {
      mounted.result.current.extra.restore();
    });
    await waitFor(() => expect(mounted.result.current.extra.pending).toBe(false));

    expect(ads.shown).toEqual([REWARD_PLACEMENTS.streakRestore]);
    expect(harness.storage.store.get(STORAGE_KEYS.daily)).toBe(before);
    expect(mounted.result.current.extra.lastOutcome).toBe(result);
    expect(mounted.result.current.extra.offer).toEqual({ count: 12, lastDay: addDays(D, 3) });
    expect(harness.analytics.byName("streak_restore_result")).toEqual([
      { name: "streak_restore_result", outcome },
    ]);
  });

  it("two presses while the ad is showing show one ad and restore once", async () => {
    const ads = deferredAds();
    const harness = harnessOn(2, ads.service);
    const mounted = await mountRestore(harness);

    await act(async () => {
      mounted.result.current.extra.restore();
      mounted.result.current.extra.restore();
    });
    expect(mounted.result.current.extra.pending).toBe(true);
    await act(async () => {
      mounted.result.current.extra.restore();
    });
    await act(async () => {
      ads.finish("earned");
    });
    await waitFor(() => expect(mounted.result.current.extra.pending).toBe(false));

    expect(ads.shown).toEqual([REWARD_PLACEMENTS.streakRestore]);
    expect(harness.analytics.count("streak_restore_result")).toBe(1);
    expect(savedDaily(harness.storage).streak.bridgedThrough).toBe(addDays(D, 1));
    expect(mounted.result.current.daily.streak.current).toBe(12);
  });

  it("honours the offer shown when the ad started, after its last day has passed", async () => {
    const ads = deferredAds();
    const harness = harnessOn(3, ads.service);
    const mounted = await mountRestore(harness);
    expect(mounted.result.current.extra.offer).toEqual({ count: 12, lastDay: addDays(D, 3) });

    await act(async () => {
      mounted.result.current.extra.restore();
    });
    // Midnight passes while the ad is on screen.
    harness.clock.reading = {
      ...harness.clock.reading,
      wallMs: harness.clock.reading.wallMs + DAY,
      uptimeMs: harness.clock.reading.uptimeMs! + DAY,
    };
    await act(async () => {
      await mounted.result.current.daily.refresh();
    });
    expect(mounted.result.current.daily.today).toBe(addDays(D, 4));
    expect(mounted.result.current.extra.offer).toBeNull();

    await act(async () => {
      ads.finish("earned");
    });
    await waitFor(() => expect(mounted.result.current.extra.pending).toBe(false));

    expect(savedDaily(harness.storage).streak.bridgedThrough).toBe(addDays(D, 3));
    expect(mounted.result.current.daily.streak.current).toBe(12);
    expect(mounted.result.current.extra.lastOutcome).toBe("earned");
  });

  it("does nothing and shows no ad when there is no offer", async () => {
    const ads = createMockAdService();
    const harness = harnessOn(1, ads);
    const mounted = await mountRestore(harness);
    const before = harness.storage.store.get(STORAGE_KEYS.daily);
    expect(mounted.result.current.extra.offer).toBeNull();

    await act(async () => {
      mounted.result.current.extra.restore();
    });

    expect(ads.shown).toEqual([]);
    expect(mounted.result.current.extra.lastOutcome).toBeNull();
    expect(harness.storage.store.get(STORAGE_KEYS.daily)).toBe(before);
    expect(harness.analytics.count("streak_restore_offer")).toBe(0);
    expect(harness.analytics.count("streak_restore_result")).toBe(0);
  });

  it("logs an offer once per launch, not on every render", async () => {
    const harness = harnessOn(2);
    const first = await mountRestore(harness);
    await first.rerender({});
    await waitFor(() => expect(first.result.current.extra.offer).not.toBeNull());
    expect(harness.analytics.count("streak_restore_offer")).toBe(1);
    await first.unmount();

    const second = await mountRestore(harness);
    await waitFor(() => expect(second.result.current.extra.offer).not.toBeNull());
    // A new launch may log it again.
    expect(harness.analytics.count("streak_restore_offer")).toBe(2);
  });
});

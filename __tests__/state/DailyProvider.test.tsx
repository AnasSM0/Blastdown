import { act, waitFor } from "@testing-library/react-native";

import { EMPTY_GUARD } from "../../src/domain/daily/dateGuard";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { defaultDaily, defaultProfile, defaultSettings } from "../../src/services/storage/schemas";
import {
  DEC_22_10H,
  HOUR,
  fakeClock,
  makeHarness,
  mountDaily,
  savedDaily,
} from "../fixtures/daily/dailyHarness";

const result = { score: 2700, stars: 1 as const, finished: true, allPlaced: true };

describe("DailyProvider", () => {
  it("opens with a stage 2 profile and settings and no Daily record", async () => {
    const harness = makeHarness();
    const profile = JSON.stringify({ ...defaultProfile(DEC_22_10H), bestScore: 4321 });
    const settings = JSON.stringify(defaultSettings());
    harness.storage.seed(STORAGE_KEYS.profile, profile);
    harness.storage.seed(STORAGE_KEYS.settings, settings);
    const mounted = await mountDaily(harness);
    await waitFor(() => expect(mounted.result.current.daily.status).toBe("ready"));
    expect(mounted.result.current.daily.today).toBe("2026-12-22");
    expect(mounted.result.current.daily.streak).toEqual({ current: 0, longest: 0, restore: null });
    expect(mounted.result.current.daily.todayResult).toBeNull();
    expect(mounted.result.current.daily.reminder).toBe("unasked");
    expect(harness.storage.store.get(STORAGE_KEYS.profile)).toBe(profile);
    expect(harness.storage.store.get(STORAGE_KEYS.settings)).toBe(settings);
  });

  it("removes results internet time proves had not yet come, and lowers the streak", async () => {
    const harness = makeHarness({
      clock: fakeClock({ wallMs: DEC_22_10H + 48 * HOUR, netMs: DEC_22_10H }),
    });
    harness.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({
        ...defaultDaily(),
        results: { "2026-12-22": result, "2026-12-23": result, "2026-12-24": result },
        streak: {
          count: 3,
          lastFinishedDate: "2026-12-24",
          longest: 3,
          bridgedThrough: null,
          held: null,
        },
        guard: { ...EMPTY_GUARD, latestDate: "2026-12-24" },
      }),
    );
    const mounted = await mountDaily(harness);
    expect(mounted.result.current.daily.today).toBe("2026-12-22");
    await waitFor(() => expect(Object.keys(savedDaily(harness.storage).results)).toHaveLength(2));
    const record = savedDaily(harness.storage);
    expect(Object.keys(record.results).sort()).toEqual(["2026-12-22", "2026-12-23"]);
    expect(record.streak.count).toBe(2);
    expect(record.streak.lastFinishedDate).toBe("2026-12-23");
    expect(mounted.result.current.daily.status).toBe("done");
  });

  it("locks the new puzzle while the date is in doubt, once per launch", async () => {
    const harness = makeHarness();
    harness.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({
        ...defaultDaily(),
        results: { "2026-12-22": result },
        guard: {
          latestDate: "2026-12-22",
          lastWallMs: DEC_22_10H,
          lastUptimeMs: HOUR,
          confirmed: null,
        },
      }),
    );
    harness.clock.reading = {
      ...harness.clock.reading,
      wallMs: DEC_22_10H + 120 * HOUR,
      uptimeMs: HOUR + 60_000,
    };
    const mounted = await mountDaily(harness);
    expect(mounted.result.current.daily.status).toBe("locked");
    expect(mounted.result.current.daily.today).toBeNull();
    await act(async () => {
      await mounted.result.current.daily.refresh();
    });
    expect(mounted.result.current.daily.status).toBe("locked");
    expect(harness.analytics.count("daily_date_doubt")).toBe(1);
    expect(savedDaily(harness.storage).results["2026-12-22"]).toEqual(result);

    // Practice of the last confirmed puzzle stays open.
    await act(async () => {
      await mounted.result.current.session.openPractice();
    });
    expect(mounted.result.current.session.loaded).toBe("practice");
    expect(mounted.result.current.session.controller.state.daily?.date).toBe("2026-12-22");

    // One connection clears it.
    harness.clock.reading = { ...harness.clock.reading, netMs: DEC_22_10H + 26 * HOUR };
    await act(async () => {
      await mounted.result.current.daily.refresh();
    });
    await waitFor(() => expect(mounted.result.current.daily.status).toBe("ready"));
    expect(mounted.result.current.daily.today).toBe("2026-12-23");
  });

  it("does not start a scored try while locked", async () => {
    const harness = makeHarness();
    harness.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({
        ...defaultDaily(),
        guard: {
          latestDate: "2026-12-22",
          lastWallMs: DEC_22_10H,
          lastUptimeMs: HOUR,
          confirmed: null,
        },
      }),
    );
    harness.clock.reading = { ...harness.clock.reading, wallMs: DEC_22_10H + 120 * HOUR };
    const mounted = await mountDaily(harness);
    expect(mounted.result.current.daily.status).toBe("locked");
    await act(async () => {
      await mounted.result.current.session.openDaily();
      await mounted.result.current.session.openPractice();
    });
    expect(mounted.result.current.session.loaded).toBe("normal");
    expect(harness.analytics.count("daily_start")).toBe(0);
  });
});

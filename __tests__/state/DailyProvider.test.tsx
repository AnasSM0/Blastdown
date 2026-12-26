import { act, waitFor } from "@testing-library/react-native";

import { EMPTY_GUARD } from "../../src/domain/daily/dateGuard";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { defaultDaily, defaultProfile, defaultSettings } from "../../src/services/storage/schemas";
import {
  DEC_22_10H,
  HOUR,
  fakeClock,
  fakeReminders,
  makeHarness,
  mountDaily,
  playMoves,
  savedDaily,
} from "../fixtures/daily/dailyHarness";
import { playOut } from "../fixtures/daily/dailyTestPlayer";
import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import { createDailyGameState } from "../../src/domain/game";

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
        // Last used on 22 Dec, in an earlier switch-on.
        guard: { latestDate: "2026-12-22", anchor: null },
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
        // Last used on 22 Dec, in an earlier switch-on.
        guard: { latestDate: "2026-12-22", anchor: null },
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

  describe("the reminder", () => {
    const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour, 0);

    function seedChoice(harness: ReturnType<typeof makeHarness>, reminder: "on" | "off") {
      harness.storage.seed(STORAGE_KEYS.daily, JSON.stringify({ ...defaultDaily(), reminder }));
    }

    it("schedules nothing while the choice is off", async () => {
      const harness = makeHarness();
      seedChoice(harness, "off");
      const mounted = await mountDaily(harness);
      await act(async () => {
        await mounted.result.current.daily.refresh();
      });
      expect(harness.reminders.replaced.length).toBeGreaterThan(0);
      expect(harness.reminders.replaced.every((times) => times.length === 0)).toBe(true);
    });

    it("schedules nothing before the player has been asked", async () => {
      const harness = makeHarness();
      await mountDaily(harness);
      expect(harness.reminders.replaced).toEqual([]);
      expect(harness.reminders.asked).toBe(0);
    });

    it("a refused permission stores off and is logged as denied", async () => {
      const harness = makeHarness({ reminders: fakeReminders(false) });
      const mounted = await mountDaily(harness);
      await act(async () => {
        await mounted.result.current.daily.setReminder("on");
      });
      expect(harness.reminders.asked).toBe(1);
      expect(savedDaily(harness.storage).reminder).toBe("off");
      expect(mounted.result.current.daily.reminder).toBe("off");
      expect(harness.analytics.byName("reminder_answer")).toEqual([
        { name: "reminder_answer", answer: "denied" },
      ]);
      expect(harness.reminders.replaced.every((times) => times.length === 0)).toBe(true);
    });

    it("an allowed permission stores on and schedules today, tomorrow and the day after", async () => {
      const harness = makeHarness();
      const mounted = await mountDaily(harness);
      await act(async () => {
        await mounted.result.current.daily.setReminder("on");
      });
      expect(savedDaily(harness.storage).reminder).toBe("on");
      expect(harness.analytics.byName("reminder_answer")).toEqual([
        { name: "reminder_answer", answer: "on" },
      ]);
      expect(harness.reminders.replaced.at(-1)).toEqual([at(22, 19), at(23, 19), at(24, 19)]);
    });

    it("turning it off cancels every reminder", async () => {
      const harness = makeHarness();
      seedChoice(harness, "on");
      const mounted = await mountDaily(harness);
      await act(async () => {
        await mounted.result.current.daily.setReminder("off");
      });
      expect(harness.reminders.replaced.at(-1)).toEqual([]);
      expect(harness.analytics.byName("reminder_answer")).toEqual([
        { name: "reminder_answer", answer: "off" },
      ]);
    });

    it("finishing today's try replaces the list without today", async () => {
      const harness = makeHarness();
      seedChoice(harness, "on");
      const mounted = await mountDaily(harness);
      await waitFor(() => expect(mounted.result.current.daily.status).toBe("ready"));
      expect(harness.reminders.replaced.at(-1)).toEqual([at(22, 19), at(23, 19), at(24, 19)]);

      await act(async () => {
        await mounted.result.current.session.openDaily();
      });
      const start = createDailyGameState(dailyPuzzleFor("2026-12-22"), false, DEC_22_10H);
      await playMoves(mounted, playOut(start, { prefer: "last", powerUps: false }).moves);
      await waitFor(() => expect(mounted.result.current.daily.status).toBe("done"));
      await waitFor(() =>
        expect(harness.reminders.replaced.at(-1)).toEqual([at(23, 19), at(24, 19), at(25, 19)]),
      );
    });
  });

  describe("the first star", () => {
    const DEC_29_01H = Date.UTC(2026, 11, 29, 1, 0);

    /** A scored try for `date` under `versionId` that ended with every piece placed. */
    function allPlacedTry(date: string, versionId: number, score: number) {
      const puzzle = dailyPuzzleFor(date);
      return {
        ...createDailyGameState(puzzle, false, DEC_29_01H - HOUR),
        daily: { date, versionId, candidate: puzzle.candidate, practice: false },
        status: "gameOver" as const,
        hand: [],
        turn: 33,
        piecesPlaced: 33,
        handRefills: 11,
        score,
      };
    }

    it("is given for placing every piece from version 2", async () => {
      const harness = makeHarness({ clock: fakeClock({ wallMs: Date.UTC(2026, 11, 29, 10, 0) }) });
      const mounted = await mountDaily(harness);
      await act(async () => {
        await mounted.result.current.daily.recordScoredTry(allPlacedTry("2026-12-29", 2, 2000));
      });
      expect(savedDaily(harness.storage).results["2026-12-29"]).toEqual({
        score: 2000,
        stars: 1,
        finished: true,
        allPlaced: true,
      });
      expect(harness.analytics.byName("daily_finish")[0]).toMatchObject({ stars: 1 });
    });

    it("follows the try's own version when it ends in the grace hours of a version 2 day", async () => {
      const harness = makeHarness({ clock: fakeClock({ wallMs: DEC_29_01H }) });
      const mounted = await mountDaily(harness);
      await act(async () => {
        await mounted.result.current.daily.recordScoredTry(allPlacedTry("2026-12-28", 1, 2000));
      });
      expect(savedDaily(harness.storage).results["2026-12-28"]).toMatchObject({
        stars: 0,
        allPlaced: true,
      });
    });
  });
});

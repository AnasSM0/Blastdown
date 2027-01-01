/**
 * Playtest finding F12 (2027-01-01): an edited Daily record with a date like
 * "9999-12-31" or an anchor time of 1e300 passed the guard, and Home then threw
 * on every launch. Every record the guard accepts must get through the streak
 * and Home calculations without throwing. Bounded and seeded.
 */
import { addDays, daysBetween, toDailyDate } from "../../../src/domain/daily/dailyDate";
import {
  isTryPastGrace,
  resolveDailyDate,
  type ClockReading,
} from "../../../src/domain/daily/dateGuard";
import {
  streakAfterFinish,
  streakAfterRemoval,
  streakAfterRestore,
  streakView,
} from "../../../src/domain/daily/streak";
import { parseDaily, pruneDailyResults } from "../../../src/services/storage/schemas";

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOUR = 3_600_000;
const NOW = Date.UTC(2027, 0, 1, 10);

const DATES = [
  "2026-12-30",
  "2026-12-31",
  "2027-01-01",
  "2027-01-03",
  "1970-01-01",
  "1969-12-31",
  "0001-01-01",
  "2099-12-31",
  "2100-01-01",
  "2999-12-31",
  "3000-01-01",
  "9999-12-31",
  "2027-02-30",
];
const TIMES = [
  NOW,
  NOW - 30 * HOUR,
  NOW + 40 * HOUR,
  0,
  -1,
  1e300,
  -1e300,
  8.64e15,
  8.64e15 + 1,
  Date.UTC(2999, 11, 31),
  Date.UTC(9999, 11, 31),
];

function record(random: () => number): string {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const date = () => (random() < 0.15 ? null : pick(DATES));
  const count = pick([0, 1, 2, 6, 365]);
  const results: Record<string, unknown> = {};
  for (let i = 0; i < 3; i++) {
    results[pick(DATES)] = { score: 100, stars: 1, finished: random() < 0.7, allPlaced: true };
  }
  return JSON.stringify({
    schemaVersion: 1,
    results,
    streak: {
      count,
      lastFinishedDate: count > 0 ? pick(DATES) : date(),
      longest: count + pick([0, 3]),
      bridgedThrough: date(),
      held: random() < 0.5 ? null : { count: pick([1, 4]), lastFinishedDate: pick(DATES) },
    },
    guard: {
      latestDate: date(),
      anchor:
        random() < 0.2
          ? null
          : {
              timeMs: pick(TIMES),
              uptimeMs: random() < 0.2 ? null : pick([HOUR, 0, -5, 1e300]),
              bootCount: random() < 0.2 ? null : pick([1, 2, -1, 1e300]),
              wallMs: pick(TIMES),
              fromInternet: random() < 0.5,
            },
    },
    reminder: "on",
  });
}

function readings(random: () => number): ClockReading[] {
  return [
    { wallMs: NOW, uptimeMs: 2 * HOUR, bootCount: 1, utcOffsetMinutes: 0, netMs: NOW },
    { wallMs: NOW, uptimeMs: 2 * HOUR, bootCount: 1, utcOffsetMinutes: 0, netMs: null },
    { wallMs: NOW - 30 * HOUR, uptimeMs: HOUR, bootCount: 2, utcOffsetMinutes: -720, netMs: null },
    {
      wallMs: NOW + Math.floor(random() * 72 * HOUR),
      uptimeMs: null,
      bootCount: null,
      utcOffsetMinutes: 840,
      netMs: null,
    },
  ];
}

/** What Home and the Daily do with a record and a reading. */
function exerciseRecord(raw: string, reading: ClockReading): void {
  const daily = parseDaily(raw);
  const guarded = resolveDailyDate(daily.guard, reading);
  const viewDate = guarded.today ?? daily.guard.latestDate;
  pruneDailyResults(daily.results);
  if (viewDate === null) return;
  const view = streakView(daily.streak, viewDate);
  streakAfterFinish(daily.streak, viewDate);
  streakAfterRestore(daily.streak, viewDate, view.restore ?? undefined);
  const finished = Object.keys(daily.results).filter((date) => daily.results[date].finished);
  streakAfterRemoval(daily.streak, finished, finished.sort().pop() ?? null);
  for (let offset = -6; offset <= 0; offset++) addDays(viewDate, offset);
  for (const date of Object.keys(daily.results)) {
    daysBetween(date, viewDate);
    isTryPastGrace(date, guarded, reading.utcOffsetMinutes);
  }
  toDailyDate(reading.netMs ?? reading.wallMs, reading.utcOffsetMinutes);
}

describe("F12: every Daily record the guard accepts is safe to use", () => {
  it("the report's two records are cut down to safe values", () => {
    const daily = parseDaily(
      JSON.stringify({
        schemaVersion: 1,
        results: {},
        streak: {
          count: 0,
          lastFinishedDate: null,
          longest: 0,
          bridgedThrough: null,
          held: { count: 3, lastFinishedDate: "9999-12-31" },
        },
        guard: {
          latestDate: "2026-12-30",
          anchor: { timeMs: 1e300, uptimeMs: HOUR, bootCount: 1, wallMs: NOW, fromInternet: true },
        },
        reminder: "on",
      }),
    );
    expect(daily.streak.held).toBeNull();
    expect(daily.guard.anchor).toBeNull();
  });

  it("a seeded fuzz of damaged records never throws", () => {
    const failures: { seed: number; error: string }[] = [];
    for (let seed = 1; seed <= 3000; seed++) {
      const random = seeded(seed);
      const raw = record(random);
      for (const reading of readings(random)) {
        try {
          exerciseRecord(raw, reading);
        } catch (error) {
          failures.push({ seed, error: String(error) });
          break;
        }
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});

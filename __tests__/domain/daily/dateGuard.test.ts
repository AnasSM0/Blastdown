import {
  EMPTY_GUARD,
  resolveDailyDate,
  type ClockReading,
  type GuardResult,
  type GuardState,
} from "../../../src/domain/daily/dateGuard";

const HOUR = 3_600_000;
const MINUTE = 60_000;
const BOOT = 7;

/** 2026-12-`day` at `hour`:`minute` UTC. Every reading here is at UTC+0
 *  unless it says otherwise. */
function at(day: number, hour: number, minute = 0): number {
  return Date.UTC(2026, 11, day, hour, minute);
}

/** One reading: the phone's clock, its time since switched on, its boot count
 *  and internet time. */
function r(
  wallMs: number,
  uptimeMs: number | null,
  bootCount: number | null,
  netMs: number | null = null,
  utcOffsetMinutes = 0,
): ClockReading {
  return { wallMs, uptimeMs, bootCount, netMs, utcOffsetMinutes };
}

/** Feed readings in order and return every result. */
function run(readings: ClockReading[], guard: GuardState = EMPTY_GUARD): GuardResult[] {
  const results: GuardResult[] = [];
  let current = guard;
  for (const reading of readings) {
    const result = resolveDailyDate(current, reading);
    results.push(result);
    current = result.guard;
  }
  return results;
}

function dates(results: GuardResult[]): (string | null)[] {
  return results.map((result) => result.today);
}

/** Offline, 22 Dec 10:00, the phone on for 1 h, boot 7. */
const START = r(at(22, 10), HOUR, BOOT);

describe("the guarded date, second version", () => {
  it("first ever, offline: the phone's date, anchored to its clock", () => {
    const [result] = run([START]);
    expect(result.today).toBe("2026-12-22");
    expect(result.removeResultsAfter).toBeNull();
    expect(result.guard).toEqual({
      latestDate: "2026-12-22",
      anchor: {
        timeMs: at(22, 10),
        uptimeMs: HOUR,
        bootCount: BOOT,
        wallMs: at(22, 10),
        fromInternet: false,
      },
    });
  });

  // (a) Review: an unseen restart locked an honest offline player for good.
  it("(a) a restart the app did not see, then offline days in that boot: never locked", () => {
    const results = run([
      r(at(22, 8), HOUR, BOOT),
      // Restarted at 17:00; opened at 20:00 with uptime already past 1 h.
      r(at(22, 20), 3 * HOUR, BOOT + 1),
      r(at(23, 9), 16 * HOUR, BOOT + 1),
      r(at(24, 9), 40 * HOUR, BOOT + 1),
      r(at(25, 9), 64 * HOUR, BOOT + 1),
    ]);
    expect(dates(results)).toEqual([
      "2026-12-22",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
    ]);
  });

  // (b) Review: a 15-minute correction locked the following days.
  it.each([
    ["+15 min", 15 * MINUTE],
    ["-15 min", -15 * MINUTE],
  ])("(b) clock changed %s in the same boot: following days right, never early", (_, shift) => {
    const results = run([
      START,
      r(at(22, 10, 1) + shift, HOUR + MINUTE, BOOT),
      // Counted 22 Dec 23:55; the clock may show the next day.
      r(at(22, 23, 55) + shift, HOUR + 13 * HOUR + 55 * MINUTE, BOOT),
      r(at(23, 0, 5) + shift, HOUR + 14 * HOUR + 5 * MINUTE, BOOT),
      r(at(24, 9) + shift, HOUR + 47 * HOUR, BOOT),
      r(at(25, 9) + shift, HOUR + 71 * HOUR, BOOT),
    ]);
    expect(dates(results)).toEqual([
      "2026-12-22",
      "2026-12-22",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
    ]);
  });

  // (c) Review: a wrong clock became the baseline once internet time arrived.
  it("(c) online with the clock a day ahead, then set back 11 min offline: stays on internet time", () => {
    const results = run([
      r(at(23, 23, 40), HOUR, BOOT, at(22, 10)),
      r(at(23, 23, 29), HOUR + MINUTE, BOOT),
      r(at(23, 23, 59), HOUR + 31 * MINUTE, BOOT),
    ]);
    expect(dates(results)).toEqual(["2026-12-22", "2026-12-22", "2026-12-22"]);
  });

  // (d) Review: inside the 30-minute throttle a changed clock locked the Daily
  // while online.
  it("(d) online, then the clock moved a day on in the same boot without internet time: not locked", () => {
    const results = run([
      r(at(22, 10), HOUR, BOOT, at(22, 10)),
      r(at(23, 10, 1), HOUR + MINUTE, BOOT),
    ]);
    expect(dates(results)).toEqual(["2026-12-22", "2026-12-22"]);
  });

  // (e) Review: small steps under the old 10-minute tolerance moved the date.
  it("(e) the clock walked forward in 9-minute steps in one boot: the date does not move", () => {
    const readings = [START];
    for (let step = 1; step <= 200; step++) {
      readings.push(r(at(22, 10) + step * 9 * MINUTE, HOUR + step * 30_000, BOOT));
    }
    expect(new Set(dates(run(readings)))).toEqual(new Set(["2026-12-22"]));
  });

  it("(f) a new boot one day on is accepted", () => {
    const [, result] = run([START, r(at(23, 9), 10 * MINUTE, BOOT + 1)]);
    expect(result.today).toBe("2026-12-23");
    expect(result.guard.anchor).toMatchObject({ bootCount: BOOT + 1, fromInternet: false });
  });

  it("(f) a new boot two days on is in doubt, removes nothing, keeps the guard; a corrected clock is then accepted", () => {
    const [start, doubt, corrected] = run([
      START,
      r(at(24, 9), 10 * MINUTE, BOOT + 1),
      r(at(23, 9, 5), 15 * MINUTE, BOOT + 1),
    ]);
    expect(doubt.today).toBeNull();
    expect(doubt.removeResultsAfter).toBeNull();
    expect(doubt.guard).toEqual(start.guard);
    expect(corrected.today).toBe("2026-12-23");
  });

  it("(g) a new boot with the clock behind: the latest date stays", () => {
    const [, result] = run([START, r(at(21, 9), 10 * MINUTE, BOOT + 1)]);
    expect(result.today).toBe("2026-12-22");
  });

  it("(h) three days offline without a restart: every next date", () => {
    const results = run([
      START,
      r(at(23, 10), 25 * HOUR, BOOT),
      r(at(24, 10), 49 * HOUR, BOOT),
      r(at(25, 10), 73 * HOUR, BOOT),
    ]);
    expect(dates(results)).toEqual(["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"]);
  });

  it("(i) counting on from internet time removes results; counting on from the clock never does", () => {
    const fromInternet = run([
      r(at(22, 10), HOUR, BOOT, at(22, 10)),
      r(at(22, 20), 11 * HOUR, BOOT),
    ]);
    expect(fromInternet.map((result) => result.removeResultsAfter)).toEqual([
      "2026-12-23",
      "2026-12-23",
    ]);
    const fromClock = run([START, r(at(22, 20), 11 * HOUR, BOOT)]);
    expect(fromClock.map((result) => result.removeResultsAfter)).toEqual([null, null]);
  });

  describe("(j) without a boot count", () => {
    it.each([
      ["now", BOOT, null],
      ["before", null, BOOT],
      ["either time", null, null],
    ])(
      "steady clock (boot count missing %s): counted on, two days later is fine",
      (_, first, second) => {
        const results = run([r(at(22, 10), HOUR, first), r(at(24, 10), HOUR + 48 * HOUR, second)]);
        expect(dates(results)).toEqual(["2026-12-22", "2026-12-24"]);
      },
    );

    it("a clock moved beyond the time since switched on counts as a new switch-on", () => {
      const results = run([
        r(at(22, 10), HOUR, null),
        r(at(23, 10, 1), HOUR + MINUTE, null),
        r(at(24, 10, 2), HOUR + 2 * MINUTE, null),
      ]);
      // Rule 4's known limit: without a boot count, each move of the clock
      // looks like a new switch-on and the next day is accepted each time.
      // Android always has the count, so this is the fallback only.
      expect(dates(results)).toEqual(["2026-12-22", "2026-12-23", "2026-12-24"]);
    });

    it("a clock moved two days beyond the time since switched on is in doubt", () => {
      const results = run([r(at(22, 10), HOUR, null), r(at(24, 10, 1), HOUR + MINUTE, null)]);
      expect(dates(results)).toEqual(["2026-12-22", null]);
    });
  });

  it("(k) the same boot count with the time since switched on gone back is a new switch-on", () => {
    const results = run([
      r(at(22, 10), 5 * HOUR, BOOT),
      r(at(23, 9), HOUR, BOOT),
      r(at(25, 9), 2 * HOUR, BOOT + 1),
    ]);
    expect(dates(results)).toEqual(["2026-12-22", "2026-12-23", null]);
  });

  // (l) An accepted limit, pinned on purpose: a restart with the clock just
  // before midnight gives two days.
  it("(l) a new boot at 23:55 the next day, then six minutes later: two days", () => {
    const results = run([
      START,
      r(at(23, 23, 55), 5 * MINUTE, BOOT + 1),
      r(at(24, 0, 1), 11 * MINUTE, BOOT + 1),
    ]);
    expect(dates(results)).toEqual(["2026-12-22", "2026-12-23", "2026-12-24"]);
  });

  it("restart after an internet time: the old internet time is never counted on", () => {
    const results = run([
      r(at(22, 10), 3 * MINUTE, BOOT, at(22, 10)),
      r(at(23, 10), MINUTE, BOOT + 1),
      r(at(23, 10, 5), 6 * MINUTE, BOOT + 1),
    ]);
    expect(dates(results)).toEqual(["2026-12-22", "2026-12-23", "2026-12-23"]);
    expect(results[2].removeResultsAfter).toBeNull();
  });

  it("no time since switched on: each reading is judged like a new switch-on", () => {
    const results = run([
      r(at(22, 10), null, null),
      r(at(23, 10), null, null),
      r(at(25, 10), null, null),
    ]);
    expect(dates(results)).toEqual(["2026-12-22", "2026-12-23", null]);
  });

  it("online with the phone 5 days ahead: internet time wins and later results go", () => {
    const [, result] = run([START, r(at(27, 10), HOUR + MINUTE, BOOT, at(22, 10))]);
    expect(result.today).toBe("2026-12-22");
    expect(result.removeResultsAfter).toBe("2026-12-23");
    expect(result.guard.anchor).toMatchObject({ timeMs: at(22, 10), fromInternet: true });
  });

  it("a poisoned latest date is pulled back by internet time", () => {
    const guard: GuardState = { latestDate: "2026-12-27", anchor: null };
    const result = resolveDailyDate(guard, r(at(22, 10), HOUR, BOOT, at(22, 10)));
    expect(result.today).toBe("2026-12-22");
    expect(result.guard.latestDate).toBe("2026-12-22");
  });

  it("flying west does not take a day back", () => {
    const [, result] = run([START, r(at(22, 10), HOUR + MINUTE, BOOT, at(22, 5), -600)]);
    expect(result.today).toBe("2026-12-22");
    expect(result.removeResultsAfter! >= "2026-12-22").toBe(true);
  });

  it("a doubt is cleared by one reading with internet time", () => {
    const [, doubt, cleared] = run([
      START,
      r(at(27, 10), 10 * MINUTE, BOOT + 1),
      r(at(27, 10, 1), 11 * MINUTE, BOOT + 1, at(23, 12)),
    ]);
    expect(doubt.today).toBeNull();
    expect(cleared.today).toBe("2026-12-23");
  });

  it("a time zone change opens at most the next date", () => {
    const [, result] = run([START, r(at(22, 10, 1), HOUR + MINUTE, BOOT, null, 14 * 60)]);
    expect(result.today).toBe("2026-12-23");
  });
});

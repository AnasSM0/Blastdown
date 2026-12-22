import {
  EMPTY_GUARD,
  resolveDailyDate,
  type ClockReading,
  type GuardState,
} from "../../../src/domain/daily/dateGuard";

const HOUR = 3_600_000;
const MINUTE = 60_000;
const WALL = Date.UTC(2026, 11, 22, 10, 0);
const UPTIME = HOUR;

function reading(patch: Partial<ClockReading> = {}): ClockReading {
  return { wallMs: WALL, uptimeMs: UPTIME, utcOffsetMinutes: 0, netMs: null, ...patch };
}

/** The guard after the first reading: offline, 22 Dec 10:00, phone up 1 h. */
function first(patch: Partial<ClockReading> = {}): GuardState {
  return resolveDailyDate(EMPTY_GUARD, reading(patch)).guard;
}

describe("the guarded date", () => {
  it("first ever, offline: the phone's date", () => {
    const result = resolveDailyDate(EMPTY_GUARD, reading());
    expect(result.today).toBe("2026-12-22");
    expect(result.removeResultsAfter).toBeNull();
    expect(result.guard).toEqual({
      latestDate: "2026-12-22",
      lastWallMs: WALL,
      lastUptimeMs: UPTIME,
      confirmed: null,
    });
  });

  it("clock set back a day: stays on the latest date", () => {
    const result = resolveDailyDate(
      first(),
      reading({ wallMs: WALL - 24 * HOUR, uptimeMs: UPTIME + MINUTE }),
    );
    expect(result.today).toBe("2026-12-22");
  });

  it("honest next day", () => {
    const result = resolveDailyDate(
      first(),
      reading({ wallMs: WALL + 24 * HOUR, uptimeMs: UPTIME + 24 * HOUR }),
    );
    expect(result.today).toBe("2026-12-23");
    expect(result.guard.latestDate).toBe("2026-12-23");
  });

  it("forward 5 days with the phone left on: in doubt, nothing removed", () => {
    const result = resolveDailyDate(
      first(),
      reading({ wallMs: WALL + 120 * HOUR, uptimeMs: UPTIME + MINUTE }),
    );
    expect(result.today).toBeNull();
    expect(result.guard.latestDate).toBe("2026-12-22");
    expect(result.removeResultsAfter).toBeNull();
  });

  it("stays in doubt while the changed clock keeps running", () => {
    const doubt = resolveDailyDate(
      first(),
      reading({ wallMs: WALL + 120 * HOUR, uptimeMs: UPTIME + MINUTE }),
    );
    const later = resolveDailyDate(
      doubt.guard,
      reading({ wallMs: WALL + 120 * HOUR + 5 * MINUTE, uptimeMs: UPTIME + 6 * MINUTE }),
    );
    expect(later.today).toBeNull();
  });

  it("restart, next day", () => {
    const result = resolveDailyDate(
      first(),
      reading({ wallMs: WALL + 24 * HOUR, uptimeMs: 5 * MINUTE }),
    );
    expect(result.today).toBe("2026-12-23");
  });

  it("restart, 3 days on: in doubt", () => {
    const result = resolveDailyDate(
      first(),
      reading({ wallMs: WALL + 72 * HOUR, uptimeMs: 5 * MINUTE }),
    );
    expect(result.today).toBeNull();
  });

  it("no uptime counter, next day", () => {
    const result = resolveDailyDate(
      first({ uptimeMs: null }),
      reading({ wallMs: WALL + 24 * HOUR, uptimeMs: null }),
    );
    expect(result.today).toBe("2026-12-23");
  });

  it("online with the phone 5 days ahead: internet time wins and later results go", () => {
    const result = resolveDailyDate(
      first(),
      reading({ wallMs: WALL + 120 * HOUR, uptimeMs: UPTIME + MINUTE, netMs: WALL }),
    );
    expect(result.today).toBe("2026-12-22");
    expect(result.removeResultsAfter).toBe("2026-12-23");
  });

  it("a poisoned latest date is pulled back by internet time", () => {
    const guard: GuardState = { ...first(), latestDate: "2026-12-27" };
    const result = resolveDailyDate(guard, reading({ netMs: WALL }));
    expect(result.today).toBe("2026-12-22");
    expect(result.guard.latestDate).toBe("2026-12-22");
  });

  it("flying west does not take a day back", () => {
    const result = resolveDailyDate(
      first(),
      reading({ utcOffsetMinutes: -600, netMs: Date.UTC(2026, 11, 22, 5, 0) }),
    );
    expect(result.today).toBe("2026-12-22");
    expect(result.removeResultsAfter! >= "2026-12-22").toBe(true);
  });

  it("confirmed online, then the clock moved 5 days offline: in doubt, nothing removed", () => {
    const confirmed = first({ netMs: WALL });
    expect(confirmed.confirmed).toEqual({ netMs: WALL, uptimeMs: UPTIME });
    const result = resolveDailyDate(
      confirmed,
      reading({ wallMs: WALL + 120 * HOUR, uptimeMs: UPTIME + 2 * HOUR }),
    );
    expect(result.today).toBeNull();
    expect(result.removeResultsAfter).toBeNull();
  });

  it("confirmed online, honest clock offline later the same boot: counts on", () => {
    const confirmed = first({ netMs: WALL });
    const result = resolveDailyDate(
      confirmed,
      reading({ wallMs: WALL + 15 * HOUR, uptimeMs: UPTIME + 15 * HOUR }),
    );
    expect(result.today).toBe("2026-12-23");
    expect(result.guard.confirmed).toEqual({ netMs: WALL, uptimeMs: UPTIME });
  });

  it("a doubt is cleared by one reading with internet time", () => {
    const doubt = resolveDailyDate(
      first(),
      reading({ wallMs: WALL + 120 * HOUR, uptimeMs: UPTIME + MINUTE }),
    );
    expect(doubt.today).toBeNull();
    const cleared = resolveDailyDate(
      doubt.guard,
      reading({
        wallMs: WALL + 120 * HOUR,
        uptimeMs: UPTIME + 2 * MINUTE,
        netMs: WALL + 26 * HOUR,
      }),
    );
    expect(cleared.today).toBe("2026-12-23");
  });

  it("a week offline, honest: every next date, never in doubt", () => {
    let guard = first();
    for (let day = 1; day <= 7; day++) {
      const result = resolveDailyDate(
        guard,
        reading({ wallMs: WALL + day * 24 * HOUR, uptimeMs: UPTIME + day * 24 * HOUR }),
      );
      expect(result.today).toBe(`2026-12-${22 + day}`);
      guard = result.guard;
    }
  });

  it("a time zone change opens at most the next date", () => {
    const result = resolveDailyDate(
      first(),
      reading({ wallMs: WALL + MINUTE, uptimeMs: UPTIME + MINUTE, utcOffsetMinutes: 14 * 60 }),
    );
    expect(result.today).toBe("2026-12-23");
  });

  // Seen on the emulator: internet time confirmed early in a boot, then the
  // phone restarted twice offline. Once the new boot's uptime passed the old
  // confirmed uptime, the old internet time came back and removed a result.
  it("restart after a confirmed time: the old internet time is never counted on", () => {
    const confirmed = first({ netMs: WALL, uptimeMs: 3 * MINUTE });
    const restarted = resolveDailyDate(
      confirmed,
      reading({ wallMs: WALL + 24 * HOUR, uptimeMs: MINUTE }),
    );
    expect(restarted.today).toBe("2026-12-23");
    expect(restarted.guard.confirmed).toBeNull();
    const later = resolveDailyDate(
      restarted.guard,
      reading({ wallMs: WALL + 24 * HOUR + 5 * MINUTE, uptimeMs: 6 * MINUTE }),
    );
    expect(later.today).toBe("2026-12-23");
    expect(later.removeResultsAfter).toBeNull();
  });

  it("a restart the app did not see (uptime already past the last reading): the old internet time is not used", () => {
    // 08:05, five minutes after switching on, online.
    const morning = Date.UTC(2026, 11, 22, 8, 5);
    const confirmed = first({ wallMs: morning, uptimeMs: 5 * MINUTE, netMs: morning });
    // Restarted at 20:00; the app opens at 20:30, offline. It cannot tell this
    // from a changed clock, so it neither counts on from 08:05 nor moves on.
    const evening = resolveDailyDate(
      confirmed,
      reading({ wallMs: Date.UTC(2026, 11, 22, 20, 30), uptimeMs: 30 * MINUTE }),
    );
    expect(evening.today).toBe("2026-12-22");
    expect(evening.removeResultsAfter).toBeNull();
    // Next morning, still offline: in doubt, nothing removed.
    const nextDay = resolveDailyDate(
      evening.guard,
      reading({ wallMs: Date.UTC(2026, 11, 23, 9, 0), uptimeMs: 13 * HOUR }),
    );
    expect(nextDay.today).toBeNull();
    expect(nextDay.removeResultsAfter).toBeNull();
    // Online again: the true date.
    const online = resolveDailyDate(
      nextDay.guard,
      reading({
        wallMs: Date.UTC(2026, 11, 23, 9, 1),
        uptimeMs: 13 * HOUR + MINUTE,
        netMs: Date.UTC(2026, 11, 23, 9, 1),
      }),
    );
    expect(online.today).toBe("2026-12-23");
  });

  // Review finding 2: a reading on the same date was taken as the new
  // starting point even when the clock had jumped, so the clock could be
  // walked forward a day at a time: 23:59, then 00:01 a minute later.
  it("cannot be walked forward a day at a time with the phone left on", () => {
    const start = first();
    const lateEvening = resolveDailyDate(
      start,
      reading({ wallMs: Date.UTC(2026, 11, 22, 23, 59), uptimeMs: UPTIME + MINUTE }),
    );
    expect(lateEvening.today).toBe("2026-12-22");
    const nextMinute = resolveDailyDate(
      lateEvening.guard,
      reading({ wallMs: Date.UTC(2026, 11, 23, 0, 1), uptimeMs: UPTIME + 2 * MINUTE }),
    );
    expect(nextMinute.today).toBeNull();
  });

  it("a clock set back and corrected again keeps going honestly", () => {
    const start = first();
    const setBack = resolveDailyDate(
      start,
      reading({ wallMs: WALL - 24 * HOUR, uptimeMs: UPTIME + MINUTE }),
    );
    expect(setBack.today).toBe("2026-12-22");
    const nextDay = resolveDailyDate(
      setBack.guard,
      reading({ wallMs: WALL + 15 * HOUR, uptimeMs: UPTIME + 15 * HOUR }),
    );
    expect(nextDay.today).toBe("2026-12-23");
  });
});

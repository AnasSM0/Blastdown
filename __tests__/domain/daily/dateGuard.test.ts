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

  it("confirmed online, then the clock changed offline: confirmed time still wins", () => {
    const confirmed = first({ netMs: WALL });
    expect(confirmed.confirmed).toEqual({ netMs: WALL, uptimeMs: UPTIME });
    const result = resolveDailyDate(
      confirmed,
      reading({ wallMs: WALL + 120 * HOUR, uptimeMs: UPTIME + 2 * HOUR }),
    );
    expect(result.today).toBe("2026-12-22");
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
});

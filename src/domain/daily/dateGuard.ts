import { DAILY_CLOCK_TOLERANCE_MS, DAILY_TRY_GRACE_HOUR } from "../../config/daily";
import { daysBetween, toDailyDate, type DailyDate } from "./dailyDate";

/**
 * A time the guard counts on from while the phone stays switched on: the time
 * itself, the time since switched on and the boot count at that moment, and
 * whether the time came from the internet. `wallMs` is the phone's clock at
 * that moment, used only where the boot count cannot be read.
 */
export type GuardAnchor = {
  timeMs: number;
  uptimeMs: number | null;
  bootCount: number | null;
  wallMs: number;
  fromInternet: boolean;
};

/** What the Daily remembers to guard its date. */
export type GuardState = {
  latestDate: DailyDate | null;
  anchor: GuardAnchor | null;
};

export const EMPTY_GUARD: GuardState = { latestDate: null, anchor: null };

export type ClockReading = {
  /** The phone's clock. The player can change it. */
  wallMs: number;
  /** Time since the phone was switched on; null where it cannot be read. */
  uptimeMs: number | null;
  /** How many times the phone has been switched on; null where it cannot be
   *  read. Changing the clock does not touch it. */
  bootCount: number | null;
  utcOffsetMinutes: number;
  /** Internet time; null when offline, slow, failed or not asked. */
  netMs: number | null;
};

export type GuardResult = {
  /** Null when the date is in doubt. */
  today: DailyDate | null;
  guard: GuardState;
  /** Results dated after this are removed. Null when nothing is proven. */
  removeResultsAfter: DailyDate | null;
  /** The time the guard counts from: internet time, the anchor plus the time
   *  since switched on, or the clock it accepted. Null when in doubt. */
  timeMs: number | null;
};

const DAY_MS = 86_400_000;

/** The latest offset from UTC anywhere on Earth: a date past this has not come anywhere. */
const LATEST_OFFSET_MINUTES = 14 * 60;

function later(a: DailyDate, b: DailyDate): DailyDate {
  return daysBetween(a, b) > 0 ? b : a;
}

/**
 * Whether `reading` comes from the same switch-on as the anchor: the time
 * since switched on has not gone back, and the boot count is the same. Where
 * the boot count cannot be read on either side, the moment of switching on as
 * the clock tells it (clock minus time since switched on) must not have moved
 * by more than the tolerance.
 */
function sameSwitchOn(anchor: GuardAnchor, reading: ClockReading): boolean {
  if (anchor.uptimeMs === null || reading.uptimeMs === null) return false;
  if (reading.uptimeMs < anchor.uptimeMs) return false;
  if (anchor.bootCount !== null && reading.bootCount !== null) {
    return anchor.bootCount === reading.bootCount;
  }
  const switchedOn = reading.wallMs - reading.uptimeMs;
  const anchorSwitchedOn = anchor.wallMs - anchor.uptimeMs;
  return Math.abs(switchedOn - anchorSwitchedOn) <= DAILY_CLOCK_TOLERANCE_MS;
}

/** Today from a time the guard trusts as coming from the internet: results
 *  past the latest date anywhere on Earth go, and so does a latest date past
 *  it. */
function fromInternetTime(
  latestDate: DailyDate | null,
  timeMs: number,
  utcOffsetMinutes: number,
): { today: DailyDate; ceiling: DailyDate } {
  const ceiling = toDailyDate(timeMs, LATEST_OFFSET_MINUTES);
  const local = toDailyDate(timeMs, utcOffsetMinutes);
  const latest = latestDate !== null && daysBetween(ceiling, latestDate) <= 0 ? latestDate : local;
  return { today: later(latest, local), ceiling };
}

/**
 * Today's date for the Daily, never trusting the phone's clock alone (design:
 * "The guard's rules, second version"). The date never goes back except where
 * internet time proves it had not yet come.
 *
 * 1. Internet time decides, removes results past the latest date anywhere on
 *    Earth, and becomes the anchor.
 * 2. Without it, in the same switch-on as the anchor, the time is the anchor
 *    plus the time since switched on that has passed. The clock is not read
 *    and the anchor does not move.
 * 3. Otherwise (a new switch-on, or no anchor) the clock is read: the
 *    remembered date or an earlier one keeps the remembered date, the next day
 *    is accepted, and more than a day ahead is in doubt with the guard kept
 *    as it was. An accepted date anchors to the clock.
 * 4. Where the boot count cannot be read, `sameSwitchOn` falls back to the
 *    moment of switching on as the clock tells it.
 */
export function resolveDailyDate(guard: GuardState, reading: ClockReading): GuardResult {
  const anchorNow = (timeMs: number, fromInternet: boolean): GuardAnchor => ({
    timeMs,
    uptimeMs: reading.uptimeMs,
    bootCount: reading.bootCount,
    wallMs: reading.wallMs,
    fromInternet,
  });

  // Rule 1.
  if (reading.netMs !== null) {
    const { today, ceiling } = fromInternetTime(
      guard.latestDate,
      reading.netMs,
      reading.utcOffsetMinutes,
    );
    return {
      today,
      guard: { latestDate: today, anchor: anchorNow(reading.netMs, true) },
      removeResultsAfter: ceiling,
      timeMs: reading.netMs,
    };
  }

  // Rule 2.
  const { anchor } = guard;
  if (anchor !== null && anchor.uptimeMs !== null && sameSwitchOn(anchor, reading)) {
    const timeMs = anchor.timeMs + ((reading.uptimeMs as number) - anchor.uptimeMs);
    if (anchor.fromInternet) {
      const { today, ceiling } = fromInternetTime(
        guard.latestDate,
        timeMs,
        reading.utcOffsetMinutes,
      );
      return { today, guard: { latestDate: today, anchor }, removeResultsAfter: ceiling, timeMs };
    }
    const local = toDailyDate(timeMs, reading.utcOffsetMinutes);
    const today = guard.latestDate === null ? local : later(guard.latestDate, local);
    return { today, guard: { latestDate: today, anchor }, removeResultsAfter: null, timeMs };
  }

  // Rule 3.
  const phoneDate = toDailyDate(reading.wallMs, reading.utcOffsetMinutes);
  const latest = guard.latestDate;
  const accept = (today: DailyDate): GuardResult => ({
    today,
    guard: { latestDate: today, anchor: anchorNow(reading.wallMs, false) },
    removeResultsAfter: null,
    timeMs: reading.wallMs,
  });
  if (latest === null) {
    return accept(phoneDate);
  }
  const ahead = daysBetween(latest, phoneDate);
  if (ahead <= 0) {
    return accept(latest);
  }
  if (ahead === 1) {
    return accept(phoneDate);
  }
  // In doubt: the old anchor is kept, so a corrected clock is judged afresh.
  return { today: null, guard, removeResultsAfter: null, timeMs: null };
}

/**
 * Whether a try for `tryDate` is past its grace: past `DAILY_TRY_GRACE_HOUR`
 * of the next day, or later, where the player is. Worked out from the guard's
 * answer, never from the phone clock alone (playtest finding F6). Where the
 * guard kept a later date than its time reads (a clock set back), the time is
 * taken as the start of the guarded day. In doubt, no try is past its grace.
 */
export function isTryPastGrace(
  tryDate: DailyDate,
  guarded: Pick<GuardResult, "today" | "timeMs">,
  utcOffsetMinutes: number,
): boolean {
  if (guarded.today === null || guarded.timeMs === null) return false;
  const startOfToday = daysBetween("1970-01-01", guarded.today) * DAY_MS;
  const instant = Math.max(guarded.timeMs + utcOffsetMinutes * 60_000, startOfToday);
  const localDate = toDailyDate(instant, 0);
  const hour = new Date(instant).getUTCHours();
  const days = daysBetween(tryDate, localDate);
  return days >= 2 || (days === 1 && hour >= DAILY_TRY_GRACE_HOUR);
}

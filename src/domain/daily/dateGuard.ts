import { DAILY_CLOCK_TOLERANCE_MS } from "../../config/daily";
import { daysBetween, toDailyDate, type DailyDate } from "./dailyDate";

/**
 * What the Daily remembers to guard its date. `lastWallMs` and `lastUptimeMs`
 * are the phone's clock and its time since switched on at the last reading the
 * guard accepted; `confirmed` pairs the last internet time with the time
 * since switched on when it arrived.
 */
export type GuardState = {
  latestDate: DailyDate | null;
  lastWallMs: number | null;
  lastUptimeMs: number | null;
  confirmed: { netMs: number; uptimeMs: number } | null;
};

export const EMPTY_GUARD: GuardState = {
  latestDate: null,
  lastWallMs: null,
  lastUptimeMs: null,
  confirmed: null,
};

export type ClockReading = {
  /** The phone's clock. The player can change it. */
  wallMs: number;
  /** Time since the phone was switched on; null where it cannot be read. */
  uptimeMs: number | null;
  utcOffsetMinutes: number;
  /** Internet time; null when offline, slow or failed. */
  netMs: number | null;
};

export type GuardResult = {
  /** Null when the date is in doubt. */
  today: DailyDate | null;
  guard: GuardState;
  /** Results dated after this are removed. Null when nothing is proven. */
  removeResultsAfter: DailyDate | null;
};

/** The latest offset from UTC anywhere on Earth: a date past this has not come anywhere. */
const LATEST_OFFSET_MINUTES = 14 * 60;

function later(a: DailyDate, b: DailyDate): DailyDate {
  return daysBetween(a, b) > 0 ? b : a;
}

/**
 * The confirmed internet time still belongs to this reading: the phone has not
 * restarted and its clock has not been changed since the last accepted
 * reading. The time since switched on did not go back, and the moment the
 * phone was switched on, as its clock tells it (clock minus time since
 * switched on), has not moved. After a restart the old pair would count on
 * from the wrong start, and after a clock change it cannot be told from one.
 */
function confirmedStillHolds(guard: GuardState, reading: ClockReading): boolean {
  const { confirmed, lastWallMs, lastUptimeMs } = guard;
  if (confirmed === null || reading.uptimeMs === null) return false;
  if (lastWallMs === null || lastUptimeMs === null) return false;
  if (reading.uptimeMs < lastUptimeMs || reading.uptimeMs < confirmed.uptimeMs) return false;
  const switchedOn = reading.wallMs - reading.uptimeMs;
  const lastSwitchedOn = lastWallMs - lastUptimeMs;
  return Math.abs(switchedOn - lastSwitchedOn) <= DAILY_CLOCK_TOLERANCE_MS;
}

function trustedTime(guard: GuardState, reading: ClockReading): number | null {
  if (reading.netMs !== null) {
    return reading.netMs;
  }
  const { confirmed } = guard;
  if (confirmed !== null && reading.uptimeMs !== null && confirmedStillHolds(guard, reading)) {
    return confirmed.netMs + (reading.uptimeMs - confirmed.uptimeMs);
  }
  return null;
}

/**
 * Today's date for the Daily, never trusting the phone's clock alone. Online
 * (or counting on from an internet time confirmed earlier in the same switch-on,
 * with the clock unchanged since), internet time decides and
 * results for dates that had not yet come anywhere are removed. Offline, the
 * date never goes back, and it moves forward only when the clock moved with
 * the time since switched on, or by at most a day across a restart.
 * Otherwise the date is in doubt and nothing is taken away.
 */
export function resolveDailyDate(guard: GuardState, reading: ClockReading): GuardResult {
  const accepted = (today: DailyDate): GuardState => ({
    latestDate: today,
    lastWallMs: reading.wallMs,
    lastUptimeMs: reading.uptimeMs,
    confirmed:
      reading.netMs !== null && reading.uptimeMs !== null
        ? { netMs: reading.netMs, uptimeMs: reading.uptimeMs }
        : reading.netMs !== null
          ? null
          : confirmedStillHolds(guard, reading)
            ? guard.confirmed
            : null,
  });

  const trusted = trustedTime(guard, reading);
  if (trusted !== null) {
    const ceiling = toDailyDate(trusted, LATEST_OFFSET_MINUTES);
    const local = toDailyDate(trusted, reading.utcOffsetMinutes);
    const latest =
      guard.latestDate !== null && daysBetween(ceiling, guard.latestDate) <= 0
        ? guard.latestDate
        : local;
    const today = later(latest, local);
    return { today, guard: accepted(today), removeResultsAfter: ceiling };
  }

  const phoneDate = toDailyDate(reading.wallMs, reading.utcOffsetMinutes);
  const latest = guard.latestDate;
  if (latest === null) {
    return { today: phoneDate, guard: accepted(phoneDate), removeResultsAfter: null };
  }
  const restarted =
    reading.uptimeMs === null ||
    guard.lastUptimeMs === null ||
    guard.lastWallMs === null ||
    reading.uptimeMs < guard.lastUptimeMs;
  // How far the clock moved beyond the time since switched on.
  const drift = restarted
    ? 0
    : reading.wallMs -
      (guard.lastWallMs as number) -
      ((reading.uptimeMs as number) - (guard.lastUptimeMs as number));

  if (daysBetween(latest, phoneDate) <= 0) {
    // A changed clock is never the new starting point, or it could be walked
    // forward a little at a time.
    const steady = restarted || Math.abs(drift) <= DAILY_CLOCK_TOLERANCE_MS;
    return {
      today: latest,
      guard: steady ? accepted(latest) : guard,
      removeResultsAfter: null,
    };
  }

  const believable = restarted
    ? daysBetween(latest, phoneDate) <= 1
    : drift <= DAILY_CLOCK_TOLERANCE_MS;
  if (believable) {
    return { today: phoneDate, guard: accepted(phoneDate), removeResultsAfter: null };
  }
  // In doubt: keep the last accepted reading, so a changed clock that keeps
  // running is never measured against itself.
  return { today: null, guard, removeResultsAfter: null };
}

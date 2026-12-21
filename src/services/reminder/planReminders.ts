import { REMINDER_DAYS_AHEAD, REMINDER_HOUR } from "../../config/daily";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * When to remind the player: `REMINDER_HOUR` local time on the next
 * `REMINDER_DAYS_AHEAD` days that still need one. Today counts only when its
 * Daily is not done and the hour has not yet come. Times are epoch ms.
 */
export function planReminders(
  nowMs: number,
  utcOffsetMinutes: number,
  doneToday: boolean,
): number[] {
  const offset = utcOffsetMinutes * MINUTE;
  const local = nowMs + offset;
  const dayStart = Math.floor(local / DAY) * DAY;
  const times: number[] = [];
  for (let day = 0; times.length < REMINDER_DAYS_AHEAD; day++) {
    const at = dayStart + day * DAY + REMINDER_HOUR * HOUR;
    if (day === 0 && (doneToday || local >= at)) continue;
    times.push(at - offset);
  }
  return times;
}

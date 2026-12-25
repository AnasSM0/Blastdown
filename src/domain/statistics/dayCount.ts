import { STATISTICS } from "../../config/statistics";
import { addDays, daysBetween, type DailyDate } from "../daily/dailyDate";

/** What the game remembers to count its own days. Stays on the phone. */
export type DayCountState = {
  firstOpenDate: DailyDate;
  /** The highest day number recorded, uncapped. */
  lastRecordedDay: number | null;
};

/** What every sent event says about the player's time with the game. */
export type DayStamp = { dayN: number; cohortWeek: string };

/** The week of a long-time player's first open, so that they do not stand out. */
export const OLDER_WEEK = "older";

const THURSDAY = 3;

/** The ISO week of a date, as "2026-W52": the week belongs to the year that
 *  holds its Thursday. */
export function firstOpenWeek(date: DailyDate): string {
  // 1970-01-05 was a Monday.
  const weekday = ((daysBetween("1970-01-05", date) % 7) + 7) % 7;
  const thursday = addDays(date, THURSDAY - weekday);
  const year = thursday.slice(0, 4);
  const week = Math.floor(daysBetween(`${year}-01-01`, thursday) / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

function dayNumber(state: DayCountState, today: DailyDate): number {
  return Math.max(0, daysBetween(state.firstOpenDate, today));
}

export function stampFor(state: DayCountState, today: DailyDate): DayStamp {
  const day = dayNumber(state, today);
  return day > STATISTICS.dayCap
    ? { dayN: STATISTICS.dayCap + 1, cohortWeek: OLDER_WEEK }
    : { dayN: day, cohortWeek: firstOpenWeek(state.firstOpenDate) };
}

/** Counts `today`. First open when `state` is null. `record` is true at most
 *  once for a calendar date, and only for a day number above the last one, so
 *  a clock set back records nothing. */
export function advanceDay(
  state: DayCountState | null,
  today: DailyDate,
): { state: DayCountState; stamp: DayStamp; record: boolean } {
  const current = state ?? { firstOpenDate: today, lastRecordedDay: null };
  const day = dayNumber(current, today);
  const record = current.lastRecordedDay === null || day > current.lastRecordedDay;
  return {
    state: record ? { ...current, lastRecordedDay: day } : current,
    stamp: stampFor(current, today),
    record,
  };
}

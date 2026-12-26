import { addDays, type DailyDate } from "../domain/daily/dailyDate";
import type { DailyResult } from "../services/storage/schemas";

/** One day of the Daily calendar. There is no "missed" state: the game cannot
 *  tell a missed day from one before it was installed, one whose result was
 *  dropped, or one a streak restore covered. Such days are simply empty. */
export type CalendarDay = {
  date: DailyDate;
  day: number;
  /** "stars": finished (its stars may be 0). "started": tried, not finished. */
  state: "stars" | "started" | "empty";
  stars: 0 | 1 | 2 | 3;
  today: boolean;
};

/** A month laid out in weeks from Monday; `null` pads the first and last week. */
export type CalendarMonth = {
  year: number;
  month: number;
  title: string;
  weeks: (CalendarDay | null)[][];
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function yearMonth(date: DailyDate): { year: number; month: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

/** Monday 0 … Sunday 6, for a date's day of the week. */
function weekdayFromMonday(date: DailyDate): number {
  const sundayFirst = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (sundayFirst + 6) % 7;
}

function monthOf(
  year: number,
  month: number,
  results: Readonly<Record<DailyDate, DailyResult>>,
  today: DailyDate,
): CalendarMonth {
  const first = `${year}-${pad2(month)}-01`;
  const cells: (CalendarDay | null)[] = Array.from(
    { length: weekdayFromMonday(first) },
    () => null,
  );
  for (let date = first; yearMonth(date).month === month; date = addDays(date, 1)) {
    const result = results[date];
    cells.push({
      date,
      day: Number(date.slice(8, 10)),
      state: result ? (result.finished ? "stars" : "started") : "empty",
      stars: result && result.finished ? result.stars : 0,
      today: date === today,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  const weeks: (CalendarDay | null)[][] = [];
  for (let start = 0; start < cells.length; start += 7) {
    weeks.push(cells.slice(start, start + 7));
  }
  return { year, month, title: `${MONTH_NAMES[month - 1]} ${year}`, weeks };
}

/** The Daily calendar's months, newest first: from today's month back to the
 *  month of the oldest kept result, and always at least today's month. */
export function calendarMonths(
  results: Readonly<Record<DailyDate, DailyResult>>,
  today: DailyDate,
): CalendarMonth[] {
  const oldest = Object.keys(results).sort()[0];
  const end = yearMonth(oldest !== undefined && oldest < today ? oldest : today);
  const months: CalendarMonth[] = [];
  let { year, month } = yearMonth(today);
  while (year > end.year || (year === end.year && month >= end.month)) {
    months.push(monthOf(year, month, results, today));
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return months;
}

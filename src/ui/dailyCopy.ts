import { addDays, type DailyDate } from "../domain/daily/dailyDate";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const MONTHS = [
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

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function parts(date: DailyDate): { weekday: number; day: number; month: number } {
  const instant = new Date(`${date}T00:00:00Z`);
  return { weekday: instant.getUTCDay(), day: instant.getUTCDate(), month: instant.getUTCMonth() };
}

/** `Tue 22 Dec`. */
export function shortDate(date: DailyDate): string {
  const { weekday, day, month } = parts(date);
  return `${WEEKDAYS[weekday]} ${day} ${MONTHS[month].slice(0, 3)}`;
}

/** `22 December`, for screen readers. */
export function longDate(date: DailyDate): string {
  const { day, month } = parts(date);
  return `${day} ${MONTHS[month]}`;
}

/** The first letter of the date's weekday. */
/** "22 Dec": the date in the game header and the shared line. */
export function dayMonth(date: DailyDate): string {
  const { day, month } = parts(date);
  return `${day} ${MONTHS[month].slice(0, 3)}`;
}

/** The one line the phone's share sheet sends. No link, no picture. */
export function shareLine(date: DailyDate, stars: number, score: number, streak: number): string {
  return `BlastDown Daily, ${dayMonth(date)}: ${stars} of 3 stars, ${score.toLocaleString(
    "en-US",
  )}. Streak ${streak}.`;
}

export function weekdayLetter(date: DailyDate): string {
  return WEEKDAYS[parts(date).weekday][0];
}

export function streakDays(count: number): string {
  return count === 1 ? "1 day" : `${count} days`;
}

export function piecesLeftLine(count: number): string {
  return count === 1 ? "1 piece left" : `${count} pieces left`;
}

/** Time until the next local midnight, when the next Daily starts. */
export function msUntilNextPuzzle(nowMs: number, utcOffsetMinutes: number): number {
  const local = nowMs + utcOffsetMinutes * MINUTE;
  return DAY - (((local % DAY) + DAY) % DAY);
}

/** `Next puzzle in 5 h 12 min`, or `Next puzzle in 12 min` in the last hour. */
export function nextPuzzleLine(msUntil: number): string {
  const minutes = Math.max(1, Math.ceil(msUntil / MINUTE));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `Next puzzle in ${hours} h ${rest} min` : `Next puzzle in ${rest} min`;
}

export function restoreOfferLine(count: number, endsToday: boolean): string {
  return `Your ${count}-day streak ended. Watch an ad to bring it back. Offer ends ${
    endsToday ? "today" : "tomorrow"
  }.`;
}

export const LOCKED_LINE = "Connect to the internet once to confirm today's date.";
export const NO_AD_LINE = "No ad is ready. Try again later.";

export type WeekDot = { date: DailyDate; letter: string; done: boolean; today: boolean };

/** The six days before `today`, then today. A day is done only with a
 *  finished scored try; a day bridged by a restore is not. */
export function weekDots(
  today: DailyDate,
  results: Readonly<Record<DailyDate, { finished: boolean }>>,
): WeekDot[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index - 6);
    return {
      date,
      letter: weekdayLetter(date),
      done: results[date]?.finished === true,
      today: index === 6,
    };
  });
}

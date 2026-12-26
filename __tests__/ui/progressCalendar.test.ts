import { calendarMonths, type CalendarDay } from "../../src/ui/progressCalendar";
import type { DailyResult } from "../../src/services/storage/schemas";

function result(stars: 0 | 1 | 2 | 3, finished = true): DailyResult {
  return { score: 2_000, stars, finished, allPlaced: finished };
}

function days(month: ReturnType<typeof calendarMonths>[number]): CalendarDay[] {
  return month.weeks.flat().filter((day): day is CalendarDay => day !== null);
}

describe("calendarMonths", () => {
  it("shows the month of today alone when nothing is kept, every day blank and today marked", () => {
    const months = calendarMonths({}, "2026-12-26");
    expect(months).toHaveLength(1);
    expect(months[0]).toMatchObject({ year: 2026, month: 12, title: "December 2026" });
    const all = days(months[0]);
    expect(all).toHaveLength(31);
    expect(all.every((day) => day.state === "empty")).toBe(true);
    expect(all.filter((day) => day.today).map((day) => day.date)).toEqual(["2026-12-26"]);
  });

  it("shows a finished day's stars, a finished day with none, and a started day", () => {
    const [december] = calendarMonths(
      {
        "2026-12-22": result(2),
        "2026-12-23": result(0),
        "2026-12-24": result(0, false),
      },
      "2026-12-26",
    );
    const byDate = new Map(days(december).map((day) => [day.date, day]));
    expect(byDate.get("2026-12-22")).toMatchObject({ state: "stars", stars: 2, day: 22 });
    expect(byDate.get("2026-12-23")).toMatchObject({ state: "stars", stars: 0 });
    expect(byDate.get("2026-12-24")).toMatchObject({ state: "started" });
    expect(byDate.get("2026-12-25")).toMatchObject({ state: "empty" });
  });

  it("runs from today's month back to the oldest kept month, newest first", () => {
    const months = calendarMonths(
      { "2026-10-05": result(1), "2026-12-01": result(3) },
      "2026-12-26",
    );
    expect(months.map((month) => month.title)).toEqual([
      "December 2026",
      "November 2026",
      "October 2026",
    ]);
    expect(days(months[1]).every((day) => day.state === "empty")).toBe(true);
    expect(days(months[1]).some((day) => day.today)).toBe(false);
  });

  it("starts each week on Monday and pads both ends", () => {
    const [december] = calendarMonths({}, "2026-12-26");
    // 1 December 2026 is a Tuesday.
    expect(december.weeks[0][0]).toBeNull();
    expect(december.weeks[0][1]).toMatchObject({ date: "2026-12-01", day: 1 });
    expect(december.weeks.every((week) => week.length === 7)).toBe(true);
    const last = december.weeks[december.weeks.length - 1];
    expect(last.filter((day) => day !== null).map((day) => day?.day)).toEqual([28, 29, 30, 31]);
    expect(last.slice(4)).toEqual([null, null, null]);
  });

  it("crosses a year end", () => {
    const months = calendarMonths({ "2026-12-30": result(1) }, "2027-01-02");
    expect(months.map((month) => month.title)).toEqual(["January 2027", "December 2026"]);
  });

  it("never gives a day a missed state", () => {
    const months = calendarMonths(
      { "2026-12-01": result(1), "2026-12-20": result(2) },
      "2026-12-26",
    );
    const states = new Set(months.flatMap((month) => days(month).map((day) => day.state)));
    expect([...states].every((state) => ["stars", "started", "empty"].includes(state))).toBe(true);
  });
});

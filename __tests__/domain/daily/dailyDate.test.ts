import {
  addDays,
  daysBetween,
  isDailyDate,
  toDailyDate,
} from "../../../src/domain/daily/dailyDate";
import { DAILY_VERSIONS, dailyVersionFor, type DailyVersion } from "../../../src/config/daily";

describe("daily dates", () => {
  it("turns an instant into the local date for an offset", () => {
    expect(toDailyDate(Date.UTC(2026, 11, 22, 23, 30), 60)).toBe("2026-12-23");
    expect(toDailyDate(Date.UTC(2026, 11, 22, 23, 30), -600)).toBe("2026-12-22");
    expect(toDailyDate(Date.UTC(2026, 11, 22, 3, 0), -300)).toBe("2026-12-21");
  });

  it("adds days across months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("counts days between two dates", () => {
    expect(daysBetween("2026-12-22", "2026-12-25")).toBe(3);
    expect(daysBetween("2026-12-25", "2026-12-22")).toBe(-3);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
  });

  it("accepts only real YYYY-MM-DD dates", () => {
    expect(isDailyDate("2026-12-22")).toBe(true);
    expect(isDailyDate("2026-2-3")).toBe(false);
    expect(isDailyDate("2026-02-30")).toBe(false);
    expect(isDailyDate("tomorrow")).toBe(false);
    expect(isDailyDate(20261222)).toBe(false);
  });
});

describe("daily versions", () => {
  it("has a first version from 2026-12-01, kept as it was, and versions in date order", () => {
    expect(DAILY_VERSIONS).toHaveLength(2);
    expect(DAILY_VERSIONS.map((entry) => entry.fromDate)).toEqual(["2026-12-01", "2026-12-29"]);
    expect(DAILY_VERSIONS.map((entry) => entry.id)).toEqual([1, 2]);
    expect(DAILY_VERSIONS[0]).toMatchObject({
      id: 1,
      fromDate: "2026-12-01",
      handCount: 11,
      handSize: 3,
      fuses: 1,
      extraFuseChance: 0.35,
      pattern: { minBlocks: 10, maxBlocks: 16, maxLineFill: 5 },
      candidateLimit: 12,
      allPlacedStar: false,
    });
  });

  it("gives the first version for dates before it", () => {
    expect(dailyVersionFor("2020-01-01").id).toBe(1);
  });

  it("gives the latest version whose start has come", () => {
    const second: DailyVersion = { ...DAILY_VERSIONS[0], id: 2, fromDate: "2027-03-01" };
    const versions = [DAILY_VERSIONS[0], second];
    expect(dailyVersionFor("2027-02-28", versions).id).toBe(1);
    expect(dailyVersionFor("2027-03-01", versions).id).toBe(2);
  });
});

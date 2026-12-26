import { DAILY_VERSIONS, dailyVersionFor, type DailyVersion } from "../../../src/config/daily";
import { addDays } from "../../../src/domain/daily/dailyDate";
import { dailyStreamSeed } from "../../../src/domain/daily/dailyCandidate";
import { PATTERN_FAMILIES, buildStartingPattern } from "../../../src/domain/daily/dailyPattern";
import { dailyPuzzleFor, dailyStars } from "../../../src/domain/daily/dailyPuzzle";

const version = DAILY_VERSIONS[0];

describe("a date's puzzle", () => {
  it("is the same every time it is asked for", () => {
    const first = dailyPuzzleFor("2026-12-22");
    expect(dailyPuzzleFor("2026-12-22")).toEqual(first);
    expect(first.date).toBe("2026-12-22");
    expect(first.versionId).toBe(1);
    expect(first.hands).toHaveLength(11);
  });

  it("differs from one date to the next", () => {
    const a = dailyPuzzleFor("2026-12-22");
    const b = dailyPuzzleFor("2026-12-23");
    expect(a.board === b.board || JSON.stringify(a.board) === JSON.stringify(b.board)).toBe(false);
    expect(JSON.stringify(a.hands)).not.toBe(JSON.stringify(b.hands));
  });

  it("can be finished by the test player on every date for 400 days", () => {
    const failed: string[] = [];
    for (let day = 0; day < 400; day++) {
      const date = addDays("2026-12-01", day);
      if (!dailyPuzzleFor(date).verified) failed.push(date);
    }
    expect(failed).toEqual([]);
  });

  it("reaches every starting-board family over 400 dates", () => {
    const families = new Set<string>();
    for (let day = 0; day < 400; day++) {
      const date = addDays("2026-12-01", day);
      const { candidate } = dailyPuzzleFor(date);
      const seed = dailyStreamSeed(date, version.id, candidate, "board");
      families.add(buildStartingPattern(seed, version).family);
    }
    expect([...families].sort()).toEqual([...PATTERN_FAMILIES].sort());
  });

  it("gives stars by score at each target", () => {
    const [one, two, three] = version.starScores;
    expect(dailyStars(0, false, version)).toBe(0);
    expect(dailyStars(one - 1, false, version)).toBe(0);
    expect(dailyStars(one, false, version)).toBe(1);
    expect(dailyStars(two - 1, false, version)).toBe(1);
    expect(dailyStars(two, false, version)).toBe(2);
    expect(dailyStars(three - 1, false, version)).toBe(2);
    expect(dailyStars(three, false, version)).toBe(3);
    expect(dailyStars(three * 10, false, version)).toBe(3);
  });

  it("version 1 keeps the old rule: placing every piece earns nothing by itself", () => {
    const v1 = DAILY_VERSIONS[0];
    expect(v1.allPlacedStar).toBe(false);
    expect(dailyStars(2000, true, v1)).toBe(0);
  });

  it("from version 2, placing every piece earns the first star", () => {
    const v2 = DAILY_VERSIONS[1];
    expect(v2.id).toBe(2);
    expect(v2.allPlacedStar).toBe(true);
    expect(dailyStars(1923, true, v2)).toBe(1);
    expect(dailyStars(1923, false, v2)).toBe(0);
    expect(dailyStars(2600, false, v2)).toBe(1);
    expect(dailyStars(2900, true, v2)).toBe(2);
    expect(dailyStars(3300, false, v2)).toBe(3);
  });

  it("version 2 is version 1 with the new star rule, from 2026-12-29", () => {
    expect(dailyVersionFor("2026-12-28").id).toBe(1);
    expect(dailyVersionFor("2026-12-29").id).toBe(2);
    const { id: _oneId, fromDate: _oneFrom, allPlacedStar: _oneRule, ...one } = DAILY_VERSIONS[0];
    const { id: _twoId, fromDate: twoFrom, allPlacedStar: _twoRule, ...two } = DAILY_VERSIONS[1];
    expect(twoFrom).toBe("2026-12-29");
    expect(two).toEqual(one);
  });

  it("keeps earlier dates when a new version starts later", () => {
    const second: DailyVersion = {
      ...version,
      id: 2,
      fromDate: "2027-03-01",
      handCount: 12,
    };
    const versions = [version, second];
    const before = dailyPuzzleFor("2027-02-28", versions);
    expect(before).toEqual(dailyPuzzleFor("2027-02-28", [version]));
    const after = dailyPuzzleFor("2027-03-01", versions);
    expect(after.versionId).toBe(2);
    expect(after.hands).toHaveLength(12);
  });
});

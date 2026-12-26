import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";

import { DAILY_VERSIONS, dailyVersionFor } from "../../../src/config/daily";
import { addDays } from "../../../src/domain/daily/dailyDate";
import { dailyPuzzleFor, dailyStars } from "../../../src/domain/daily/dailyPuzzle";
import { playDailyPuzzle } from "../../../src/domain/daily/dailySolver";

/**
 * A one-off report for the owner: what the game's own test player scores on
 * the 60 Daily Puzzles from 2026-12-29, set against the second and third star.
 * It changes nothing in the game. Run it with DAILY_STAR_REPORT=1.
 */
const run = process.env.DAILY_STAR_REPORT === "1" ? describe : describe.skip;

const FIRST_DATE = "2026-12-29";
const DAYS = 60;

run("Daily star report", () => {
  it("writes the test player's scores for 60 dates", () => {
    const version = dailyVersionFor(FIRST_DATE);
    expect(version).toBe(DAILY_VERSIONS[1]);
    const [, two, three] = version.starScores;
    const rows = Array.from({ length: DAYS }, (_, index) => {
      const date = addDays(FIRST_DATE, index);
      const puzzle = dailyPuzzleFor(date);
      const played = playDailyPuzzle(puzzle);
      return {
        date,
        candidate: puzzle.candidate,
        verified: puzzle.verified,
        score: played.score,
        allPlaced: played.allPlaced,
        stars: dailyStars(played.score, played.allPlaced, dailyVersionFor(date)),
      };
    });
    const scores = rows.map((row) => row.score).sort((a, b) => a - b);
    const middle =
      scores.length % 2 === 0
        ? (scores[scores.length / 2 - 1] + scores[scores.length / 2]) / 2
        : scores[(scores.length - 1) / 2];
    const n = (value: number) => value.toLocaleString("en-US");
    const lines = [
      "# Daily star report",
      "",
      `What the game's own test player scores on the ${DAYS} Daily Puzzles from ${FIRST_DATE}`,
      `(Daily version ${version.id}). The test player is a simple fixed strategy, not a person:`,
      "a real player may score more or less. This report changes nothing in the game.",
      "",
      "| Date | Score | All placed | Stars | Puzzle checked |",
      "| --- | ---: | :---: | :---: | :---: |",
      ...rows.map(
        (row) =>
          `| ${row.date} | ${n(row.score)} | ${row.allPlaced ? "yes" : "no"} | ${row.stars} | ${
            row.verified ? "yes" : "no"
          } |`,
      ),
      "",
      "## Summary",
      "",
      `- Lowest score: ${n(scores[0])}`,
      `- Middle score: ${n(middle)}`,
      `- Highest score: ${n(scores[scores.length - 1])}`,
      `- Dates where every piece was placed: ${rows.filter((row) => row.allPlaced).length} of ${DAYS}`,
      `- Dates reaching ${n(two)} (star 2): ${rows.filter((row) => row.score >= two).length} of ${DAYS}`,
      `- Dates reaching ${n(three)} (star 3): ${rows.filter((row) => row.score >= three).length} of ${DAYS}`,
      "",
    ];
    const dir = join(__dirname, "..", "..", "..", ".local", "tmp");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "daily-star-report.md"), lines.join("\n"));
    expect(rows).toHaveLength(DAYS);
  });
});

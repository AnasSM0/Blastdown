/// <reference types="node" />

/**
 * Sets the Daily's star targets from the test player. For each of `days`
 * dates from 2026-12-01 it takes the date's puzzle and the test player's score
 * on it, then prints the 40th, 75th and 95th percentile and how often the test
 * player placed every piece of a date's first candidate.
 *
 *   npx tsc -p tsconfig.daily-simulation.json
 *   node dist/daily-simulation/scripts/daily-simulation.js --days 400
 */
import { DAILY_VERSIONS } from "../src/config/daily";
import { buildDailyCandidate } from "../src/domain/daily/dailyCandidate";
import { addDays } from "../src/domain/daily/dailyDate";
import { dailyPuzzleFor } from "../src/domain/daily/dailyPuzzle";
import { playDailyPuzzle } from "../src/domain/daily/dailySolver";

export type DailySimulationSummary = {
  days: number;
  percentiles: { p40: number; p75: number; p95: number };
  /** Rounded to the nearest 50, as the star targets are set. */
  starTargets: [number, number, number];
  /** Share of dates whose first candidate the test player finished. */
  firstCandidateFullClearRate: number;
  /** Share of dates whose chosen puzzle the test player finished. */
  chosenFullClearRate: number;
  meanCandidate: number;
};

function percentile(sorted: readonly number[], fraction: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index];
}

function nearest50(value: number): number {
  return Math.round(value / 50) * 50;
}

export function simulateDailyDays(days: number, firstDate = "2026-12-01"): DailySimulationSummary {
  const scores: number[] = [];
  let firstFinished = 0;
  let chosenFinished = 0;
  let candidateSum = 0;
  for (let day = 0; day < days; day++) {
    const date = addDays(firstDate, day);
    const puzzle = dailyPuzzleFor(date);
    const result = playDailyPuzzle(puzzle);
    scores.push(result.score);
    if (result.allPlaced) chosenFinished += 1;
    candidateSum += puzzle.candidate;
    const first = buildDailyCandidate(date, DAILY_VERSIONS[0], 0);
    if (puzzle.candidate === 0 ? result.allPlaced : playDailyPuzzle(first).allPlaced) {
      firstFinished += 1;
    }
  }
  const sorted = [...scores].sort((a, b) => a - b);
  const percentiles = {
    p40: percentile(sorted, 0.4),
    p75: percentile(sorted, 0.75),
    p95: percentile(sorted, 0.95),
  };
  return {
    days,
    percentiles,
    starTargets: [
      nearest50(percentiles.p40),
      nearest50(percentiles.p75),
      nearest50(percentiles.p95),
    ],
    firstCandidateFullClearRate: firstFinished / days,
    chosenFullClearRate: chosenFinished / days,
    meanCandidate: candidateSum / days,
  };
}

if (require.main === module) {
  const flag = process.argv.indexOf("--days");
  const days = flag >= 0 ? Number(process.argv[flag + 1]) : 400;
  if (!Number.isInteger(days) || days <= 0) throw new Error("--days must be positive");
  process.stdout.write(`${JSON.stringify(simulateDailyDays(days), null, 2)}\n`);
}

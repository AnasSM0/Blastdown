import { DAILY_VERSIONS, dailyVersionFor, type DailyVersion } from "../../config/daily";
import { buildDailyCandidate, rememberDailyDeal, type DailyPuzzle } from "./dailyCandidate";
import type { DailyDate } from "./dailyDate";
import { playDailyPuzzle } from "./dailySolver";

export { buildDailyCandidate, type DailyPuzzle } from "./dailyCandidate";

const puzzleCache = new WeakMap<readonly DailyVersion[], Map<DailyDate, DailyPuzzle>>();

/**
 * A date's puzzle: the first candidate the test player finishes. Every phone
 * on the same Daily versions makes the same check and picks the same one. If
 * none passes within the version's `candidateLimit`, the last one is used and
 * marked unverified. `versions` is for tests; the game uses `DAILY_VERSIONS`.
 */
export function dailyPuzzleFor(
  date: DailyDate,
  versions: readonly DailyVersion[] = DAILY_VERSIONS,
): DailyPuzzle {
  let byDate = puzzleCache.get(versions);
  if (!byDate) {
    byDate = new Map();
    puzzleCache.set(versions, byDate);
  }
  const cached = byDate.get(date);
  if (cached) {
    return cached;
  }

  const version = dailyVersionFor(date, versions);
  let puzzle: DailyPuzzle | null = null;
  for (let candidate = 0; candidate < version.candidateLimit; candidate++) {
    const built = buildDailyCandidate(date, version, candidate);
    rememberDailyDeal(built);
    const verified = playDailyPuzzle(built).allPlaced;
    puzzle = { ...built, verified };
    if (verified) break;
  }
  if (!puzzle) {
    throw new Error("A Daily version must allow at least one candidate");
  }
  byDate.set(date, puzzle);
  return puzzle;
}

/** Stars for a Daily try: one for each of the version's targets reached and,
 *  in a version with `allPlacedStar`, at least one when every piece was placed. */
export function dailyStars(
  score: number,
  allPlaced: boolean,
  version: DailyVersion,
): 0 | 1 | 2 | 3 {
  const [one, two, three] = version.starScores;
  if (score >= three) return 3;
  if (score >= two) return 2;
  if (score >= one) return 1;
  return version.allPlacedStar && allPlaced ? 1 : 0;
}

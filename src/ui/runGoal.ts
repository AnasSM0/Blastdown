import { STAR_SCORES } from "../config/balance";

export type Stars = 0 | 1 | 2 | 3;

/** What the player is reaching for now: the next star, then their best score. */
export type RunGoal = {
  kind: "star" | "best" | "done";
  target: number;
  /** Where the progress bar starts. */
  from: number;
  stars: Stars;
};

/** A target passed on this turn. */
export type GoalMoment = { kind: "star"; stars: Exclude<Stars, 0> } | { kind: "best" };

type Standing = {
  score: number;
  /** Best score from earlier runs; 0 when there is none. */
  best: number;
  /** The run began under the rules before V2. Its score is not comparable, so
   *  it earns no stars. */
  classic: boolean;
};

export function starsFor(score: number): Stars {
  return STAR_SCORES.filter((target) => score >= target).length as Stars;
}

export function resolveRunGoal({ score, best, classic }: Standing): RunGoal {
  const stars = classic ? 0 : starsFor(score);
  const from = stars === 0 ? 0 : STAR_SCORES[stars - 1];
  const next = STAR_SCORES.find((target) => score < target);
  if (!classic && next !== undefined) {
    return { kind: "star", target: next, from, stars };
  }
  if (score <= best) {
    return { kind: "best", target: best, from, stars };
  }
  return { kind: "done", target: score, from, stars };
}

export type GoalProgress = {
  turn: number;
  score: number;
  /** Most stars held at any point in this run, so each is celebrated once. */
  stars: Stars;
  bestPassed: boolean;
  moment: GoalMoment | null;
};

/** Starting point for a new or reopened run. Celebrates nothing. */
export function startGoal({
  score,
  best,
  classic,
  turn,
}: Standing & { turn: number }): GoalProgress {
  return {
    turn,
    score,
    stars: classic ? 0 : starsFor(score),
    bestPassed: best > 0 && score > best,
    moment: null,
  };
}

export function advanceGoal(
  progress: GoalProgress,
  {
    score,
    best,
    classic,
    turn,
    undone = false,
  }: Standing & {
    turn: number;
    /** The turn took a move back. What it gives back is held again without a
     *  celebration: the player has already seen that star or best once, or saw
     *  the run reopen holding it. */
    undone?: boolean;
  },
): GoalProgress {
  const stars = classic ? 0 : starsFor(score);
  // The earlier score must be at or below the best: the best can finish loading
  // after a reopened run has already passed it.
  const passedBest = !progress.bestPassed && best > 0 && progress.score <= best && score > best;
  let moment: GoalMoment | null = null;
  if (undone) {
    moment = null;
  } else if (passedBest) {
    moment = { kind: "best" };
  } else if (stars !== 0 && stars > progress.stars) {
    moment = { kind: "star", stars };
  }
  return {
    turn,
    score,
    stars: stars > progress.stars ? stars : progress.stars,
    bestPassed: progress.bestPassed || passedBest,
    moment,
  };
}

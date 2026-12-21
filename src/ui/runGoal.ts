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

/** A target passed on this turn. `allPlaced` is a Daily whose every piece
 *  went down; it plays as the biggest moment a turn can have. */
export type GoalMoment =
  { kind: "star"; stars: Exclude<Stars, 0> } | { kind: "best" } | { kind: "allPlaced" };

/** The three star scores of a run: the normal ones, or a Daily's own. */
export type StarTargets = readonly [number, number, number];

type Standing = {
  score: number;
  /** Best score from earlier runs; 0 when there is none. */
  best: number;
  /** The run began under the rules before V2. Its score is not comparable, so
   *  it earns no stars. */
  classic: boolean;
  /** Star scores for this run; the normal ones when left out. */
  targets?: StarTargets;
};

export function starsFor(score: number): Stars {
  return starsAgainst(score, STAR_SCORES);
}

/** Stars a score earns against a run's own targets. */
export function starsAgainst(score: number, targets: StarTargets = STAR_SCORES): Stars {
  return targets.filter((target) => score >= target).length as Stars;
}

export function resolveRunGoal({ score, best, classic, targets = STAR_SCORES }: Standing): RunGoal {
  const stars = classic ? 0 : starsAgainst(score, targets);
  const from = stars === 0 ? 0 : targets[stars - 1];
  const next = targets.find((target) => score < target);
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
  targets,
}: Standing & { turn: number }): GoalProgress {
  return {
    turn,
    score,
    stars: classic ? 0 : starsAgainst(score, targets),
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
    targets,
  }: Standing & {
    turn: number;
    /** The turn took a move back. What it gives back is held again without a
     *  celebration: the player has already seen that star or best once, or saw
     *  the run reopen holding it. */
    undone?: boolean;
  },
): GoalProgress {
  const stars = classic ? 0 : starsAgainst(score, targets);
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

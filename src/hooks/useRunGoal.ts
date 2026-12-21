import { useState } from "react";

import {
  advanceGoal,
  resolveRunGoal,
  startGoal,
  type GoalMoment,
  type GoalProgress,
  type RunGoal,
  type StarTargets,
} from "../ui/runGoal";

type Args = {
  score: number;
  best: number;
  classic: boolean;
  sessionGeneration: number;
  turn: number;
  /** The latest turn took a move back. */
  undone?: boolean;
  /** A Daily's own star scores; the normal ones when left out. */
  targets?: StarTargets;
};

type Tracked = { sessionGeneration: number; progress: GoalProgress };

/** The current target, and the target passed on this turn if there was one. The
 *  moment is ready in the same render as its turn, so sound, praise and the
 *  target row all see it together. */
export function useRunGoal({
  score,
  best,
  classic,
  sessionGeneration,
  turn,
  undone = false,
  targets,
}: Args): {
  goal: RunGoal;
  moment: GoalMoment | null;
} {
  const now = { score, best, classic, turn, targets };
  const [tracked, setTracked] = useState<Tracked>(() => ({
    sessionGeneration,
    progress: startGoal(now),
  }));

  let current = tracked;
  if (sessionGeneration !== tracked.sessionGeneration || turn < tracked.progress.turn) {
    current = { sessionGeneration, progress: startGoal(now) };
  } else if (turn > tracked.progress.turn) {
    current = { sessionGeneration, progress: advanceGoal(tracked.progress, { ...now, undone }) };
  }
  if (current !== tracked) {
    setTracked(current);
  }

  return {
    goal: resolveRunGoal({ score, best, classic, targets }),
    moment: current.progress.moment,
  };
}

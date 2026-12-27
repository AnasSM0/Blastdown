import { useState } from "react";

import type { GameEvent } from "../domain/events";
import type { ActiveTimedPiece, GridCell, HandPiece } from "../domain/gameTypes";
import { buildCandyScene, type CandyScene } from "../ui/effects/candy";
import type { GoalMoment } from "../ui/runGoal";

type Board = {
  turn: number;
  grid: GridCell[][];
  hand: readonly HandPiece[];
  timers: Readonly<Record<string, ActiveTimedPiece>>;
};

type Args = Board & {
  /** False without the stage, and for players who asked for less motion. */
  enabled: boolean;
  sessionGeneration: number;
  events: readonly GameEvent[];
  combo: number;
  goal: GoalMoment | null;
};

type Seen = Board & { sessionGeneration: number; scene: CandyScene | null };

/** The scene of the latest turn. It is built in the render that shows the turn,
 *  so the stage covers the cleared blocks on the frame they leave the board. */
export function useCandyScene(args: Args): CandyScene | null {
  const { enabled, sessionGeneration, turn, grid, hand, timers, events, combo, goal } = args;
  const [seen, setSeen] = useState<Seen>(() => ({
    sessionGeneration,
    turn,
    grid,
    hand,
    timers,
    scene: null,
  }));
  if (
    seen.sessionGeneration === sessionGeneration &&
    seen.turn === turn &&
    seen.grid === grid &&
    seen.hand === hand &&
    seen.timers === timers
  ) {
    if (!enabled && seen.scene) {
      // The stage has gone (reduced motion switched on). Its scene is over: if
      // the stage comes back, it must not play a finished turn again.
      setSeen({ ...seen, scene: null });
    }
    return enabled ? seen.scene : null;
  }

  // A rewarded defuse changes the board without a turn. It has its own effect,
  // and the last turn's scene goes on. The continue's blast (stage 4a) also
  // comes without a turn, and is drawn as the big clear it is.
  let scene = seen.scene;
  if (sessionGeneration !== seen.sessionGeneration || turn < seen.turn) {
    scene = null;
  } else if (
    turn === seen.turn &&
    grid !== seen.grid &&
    events.some((event) => event.type === "reviveApplied")
  ) {
    scene = enabled
      ? buildCandyScene({
          id: `s${sessionGeneration}:t${turn}:continue`,
          session: sessionGeneration,
          events,
          previousGrid: seen.grid,
          previousTimers: seen.timers,
          placedColorId: undefined,
          grid,
          combo,
          goal: null,
        })
      : null;
  } else if (turn > seen.turn) {
    const placed = events.find((event) => event.type === "piecePlaced");
    scene = enabled
      ? buildCandyScene({
          id: `s${sessionGeneration}:t${turn}`,
          session: sessionGeneration,
          events,
          previousGrid: seen.grid,
          previousTimers: seen.timers,
          placedColorId: seen.hand.find((piece) => piece.handId === placed?.handId)?.colorId,
          grid,
          combo,
          goal,
        })
      : null;
  }
  setSeen({ sessionGeneration, turn, grid, hand, timers, scene });
  return enabled ? scene : null;
}

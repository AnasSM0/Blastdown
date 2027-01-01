import { useCallback } from "react";

import { givenUpRunCounts } from "../domain/adPace";
import { runId } from "../services/profile/settlement";
import { useGameSession } from "../state/GameSessionProvider";
import { useLeaveFinishedRun } from "./useLeaveFinishedRun";

/** Gives up the normal run the session holds and starts over: Pause then
 *  Restart, or NEW GAME on Home over a saved run (owner decision of
 *  2027-01-01, "Count restarted runs").
 *
 *  A run played at least a minute counts as a finished run for the pace of
 *  advertisements between runs. It is settled and its save cleared, so a game
 *  that dies during the wait brings back no run already counted; then the
 *  player leaves it by the same path as PLAY AGAIN, which shows the
 *  advertisement between runs when one is due, and `start` runs after it.
 *  Any other run is left as before: `start` runs at once and the run it
 *  replaces is settled there, counting for nothing.
 *
 *  `stillLeaving` is asked just before the advertisement would be requested,
 *  as PLAY AGAIN's is; it is also refused once the given-up run is no longer
 *  the one held. Returns whether the player waits on the leave path, so the
 *  caller can hold its screen still meanwhile. */
export function useGiveUpRun(): (start: () => void, stillLeaving: () => boolean) => boolean {
  const { controller, loaded, hasActiveRun, settleAndClearRun } = useGameSession();
  const leaveFinishedRun = useLeaveFinishedRun();
  return useCallback(
    (start: () => void, stillLeaving: () => boolean): boolean => {
      const held = controller.readState();
      if (loaded !== "normal" || !hasActiveRun || !givenUpRunCounts(held)) {
        start();
        return false;
      }
      const given = runId(held);
      settleAndClearRun({ givenUp: true });
      leaveFinishedRun(start, () => {
        const live = controller.readState();
        return runId(live) === given && live.status === "playing" && stillLeaving();
      });
      return true;
    },
    [controller, hasActiveRun, leaveFinishedRun, loaded, settleAndClearRun],
  );
}

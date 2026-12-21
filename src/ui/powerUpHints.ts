import type { GameEvent } from "../domain/events";
import type { GameState } from "../domain/gameTypes";
import { canUndo } from "../domain/selectors";

/** Which power-ups the player has already been shown a hint for. Saved with
 *  the profile, so each hint is shown once, ever. */
export type SeenHints = { freeze: boolean; defuse: boolean; undo: boolean };

export const NO_HINTS_SEEN: SeenHints = { freeze: false, defuse: false, undo: false };

/** One hint names Freeze and Defuse together (both act on a low fuse); the
 *  other names Undo. */
export type PowerUpHintId = "fuse" | "undo";

/** A fuse this low is when Freeze and Defuse are first worth knowing. */
const LOW_FUSE = 2;
/** Moves after which Undo is worth knowing, if nothing exploded before. */
const UNDO_HINT_AFTER_MOVES = 5;

/** The hint the player should see now, or null. Pure: the screen decides when
 *  it shows and goes. */
export function hintFor(
  state: GameState,
  events: readonly GameEvent[],
  seen: SeenHints,
): PowerUpHintId | null {
  if (state.status !== "playing") {
    return null;
  }
  const fuseLow = Object.values(state.activeTimers).some(
    (timer) => timer.remainingTurns <= LOW_FUSE,
  );
  if (fuseLow && !(seen.freeze && seen.defuse)) {
    return "fuse";
  }
  const exploded = events.some((event) => event.type === "explosionStarted");
  if (!seen.undo && canUndo(state) && (exploded || state.piecesPlaced >= UNDO_HINT_AFTER_MOVES)) {
    return "undo";
  }
  return null;
}

/** Whether the reason for a hint on screen is still there: a low fuse for the
 *  fuse hint, a move to take back for the Undo hint. */
export function hintStillDue(hint: PowerUpHintId, state: GameState): boolean {
  if (state.status !== "playing") {
    return false;
  }
  if (hint === "undo") {
    return canUndo(state);
  }
  return Object.values(state.activeTimers).some((timer) => timer.remainingTurns <= LOW_FUSE);
}

/** The one line the hint shows, naming only what has not been seen. */
export function hintText(hint: PowerUpHintId, seen: SeenHints): string {
  if (hint === "undo") {
    return "Want that move back? UNDO takes it back.";
  }
  if (seen.freeze) {
    return "Low fuse! DEFUSE puts the lowest one out.";
  }
  if (seen.defuse) {
    return "Low fuse! FREEZE holds every fuse a move.";
  }
  return "Low fuse! FREEZE holds it, DEFUSE puts it out.";
}

/** The seen flags after a hint has been shown. */
export function markHintSeen(seen: SeenHints, hint: PowerUpHintId | keyof SeenHints): SeenHints {
  if (hint === "fuse") {
    return { ...seen, freeze: true, defuse: true };
  }
  return { ...seen, [hint]: true };
}

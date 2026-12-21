import { useEffect, useRef, useState } from "react";

import { HINT_MIN_SHOW_MS, HINT_SEEN_AFTER_MS } from "../config/hints";
import type { GameEvent } from "../domain/events";
import type { GameState } from "../domain/gameTypes";
import { hintFor, hintStillDue, type PowerUpHintId, type SeenHints } from "../ui/powerUpHints";

type Shown = {
  id: number;
  hint: PowerUpHintId;
  /** The turn it appeared on. */
  turn: number;
  /** The flags as they were when it appeared: they fix its text. */
  seen: SeenHints;
  /** On screen long enough to count as seen (and saved). */
  saved: boolean;
  /** On screen long enough to go once the player has moved. */
  ripe: boolean;
};

type HintState = {
  shown: Shown | null;
  /** Hints saved as seen on this screen, never shown again here. */
  done: readonly PowerUpHintId[];
  /** No new hint on this turn or before it. */
  quietThrough: number;
  /** The turn of the last render, to tell a hint ended by a move. */
  lastTurn: number;
  nextId: number;
};

/**
 * The first-use hint to show now. A hint stays until it has been on screen
 * `HINT_MIN_SHOW_MS` and the player has made one more move, whichever is later,
 * or until its reason is gone. It is reported through `onSeen` (to be saved)
 * once it has been on screen `HINT_SEEN_AFTER_MS`. After one ends, no other
 * appears on the turn right after. The clocks stop while the game is paused.
 * `turn` is the presentation turn, which only moves forward.
 */
export function usePowerUpHint({
  state,
  events,
  turn,
  seen,
  onSeen,
  paused = false,
}: {
  state: GameState;
  events: readonly GameEvent[];
  turn: number;
  seen: SeenHints | undefined;
  onSeen: ((hint: PowerUpHintId) => void) | undefined;
  paused?: boolean;
}): { hint: PowerUpHintId; seen: SeenHints } | null {
  const [hints, setHints] = useState<HintState>(() => ({
    shown: null,
    done: [],
    quietThrough: -1,
    lastTurn: turn,
    nextId: 1,
  }));

  let next = hints;
  const moved = turn !== next.lastTurn;
  if (moved) {
    next = { ...next, lastTurn: turn };
  }
  const shown = next.shown;
  if (shown && (!hintStillDue(shown.hint, state) || (shown.ripe && turn !== shown.turn))) {
    // Ended by a move: that move is the turn right after. Ended by the clock:
    // the next move is.
    next = { ...next, shown: null, quietThrough: moved ? turn : turn + 1 };
  }
  if (!next.shown && seen && turn > next.quietThrough) {
    const due = hintFor(state, events, seen);
    if (due && !next.done.includes(due)) {
      next = {
        ...next,
        shown: { id: next.nextId, hint: due, turn, seen, saved: false, ripe: false },
        nextId: next.nextId + 1,
      };
    }
  }
  if (next !== hints) {
    setHints(next);
  }

  const onSeenRef = useRef(onSeen);
  useEffect(() => {
    onSeenRef.current = onSeen;
  });

  const id = next.shown?.id ?? null;
  const hint = next.shown?.hint ?? null;
  const saved = next.shown?.saved ?? true;
  const ripe = next.shown?.ripe ?? true;
  useEffect(() => {
    if (id === null || hint === null || saved || paused) return;
    const timer = setTimeout(() => {
      setHints((current) =>
        current.shown?.id === id
          ? { ...current, shown: { ...current.shown, saved: true }, done: [...current.done, hint] }
          : current,
      );
      onSeenRef.current?.(hint);
    }, HINT_SEEN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [hint, id, paused, saved]);
  useEffect(() => {
    if (id === null || ripe || paused) return;
    const timer = setTimeout(() => {
      setHints((current) =>
        current.shown?.id === id
          ? { ...current, shown: { ...current.shown, ripe: true } }
          : current,
      );
    }, HINT_MIN_SHOW_MS);
    return () => clearTimeout(timer);
  }, [id, paused, ripe]);

  return next.shown ? { hint: next.shown.hint, seen: next.shown.seen } : null;
}

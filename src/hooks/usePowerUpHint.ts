import { useEffect, useRef, useState } from "react";

import type { GameEvent } from "../domain/events";
import type { GameState } from "../domain/gameTypes";
import { hintFor, type PowerUpHintId, type SeenHints } from "../ui/powerUpHints";

type Shown = { hint: PowerUpHintId; turn: number; seen: SeenHints } | null;
type HintState = { shown: Shown; done: readonly PowerUpHintId[] };

const NOTHING_SHOWN: HintState = { shown: null, done: [] };

/**
 * The first-use hint to show now. A hint appears on the turn its moment comes,
 * is reported once through `onSeen` (to be saved), and goes with the next move.
 * It is never shown twice in one game screen, even before the saved flags come
 * back. `turn` is the presentation turn, which only moves forward.
 */
export function usePowerUpHint({
  state,
  events,
  turn,
  seen,
  onSeen,
}: {
  state: GameState;
  events: readonly GameEvent[];
  turn: number;
  seen: SeenHints | undefined;
  onSeen: ((hint: PowerUpHintId) => void) | undefined;
}): { hint: PowerUpHintId; seen: SeenHints } | null {
  const [hints, setHints] = useState<HintState>(NOTHING_SHOWN);

  let next = hints;
  if (next.shown && next.shown.turn !== turn) {
    next = { ...next, shown: null };
  }
  if (!next.shown && seen) {
    const due = hintFor(state, events, seen);
    if (due && !next.done.includes(due)) {
      // The text is fixed from the flags as they were when it appeared.
      next = { shown: { hint: due, turn, seen }, done: [...next.done, due] };
    }
  }
  if (next !== hints) {
    setHints(next);
  }

  const reported = useRef(new Set<PowerUpHintId>());
  const showing = next.shown?.hint ?? null;
  useEffect(() => {
    if (showing && !reported.current.has(showing)) {
      reported.current.add(showing);
      onSeen?.(showing);
    }
  }, [onSeen, showing]);

  return next.shown ? { hint: next.shown.hint, seen: next.shown.seen } : null;
}

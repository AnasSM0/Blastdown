import { useEffect, useRef, useState } from "react";

const BASE_MS = 250;
const MAX_MS = 600;

/** Bigger gains count a little longer, never long enough to lag behind play. */
export function countUpDuration(gain: number): number {
  return Math.min(MAX_MS, BASE_MS + gain);
}

type CountUpOptions = {
  reducedMotion?: boolean;
  startFrom?: number;
  delayMs?: number;
  /** Worked out from the gain when left out. */
  durationMs?: number;
};

/** The number to show while it counts up to `value`. A new value continues from
 *  the number on screen and always lands exactly. A lower value, and every value
 *  under reduced motion, shows at once. `delayMs` holds the number until the
 *  points have reached it. */
export function useCountUp(
  value: number,
  { reducedMotion, startFrom = value, delayMs = 0, durationMs }: CountUpOptions,
): number {
  const [shown, setShown] = useState(startFrom);
  const shownRef = useRef(startFrom);
  const heldUntilRef = useRef(0);

  useEffect(() => {
    const from = shownRef.current;
    const show = (next: number) => {
      shownRef.current = next;
      setShown(next);
    };
    if (from === value) {
      return;
    }
    const now = Date.now();
    // Points still on their way keep the number waiting, even when the next move
    // has none of its own.
    const startedAt = reducedMotion
      ? now
      : Math.max(now + delayMs, value < from ? 0 : heldUntilRef.current);
    heldUntilRef.current = startedAt;
    const held = startedAt - now;
    const life = durationMs ?? countUpDuration(value - from);
    const step = () => {
      const progress = Math.min(1, (Date.now() - startedAt) / life);
      if (reducedMotion || value < from || progress === 1) {
        show(value);
        return;
      }
      const eased = 1 - (1 - progress) ** 3;
      show(Math.round(from + (value - from) * eased));
      frame = requestAnimationFrame(step);
    };
    let frame = 0;
    const begin = () => {
      frame = requestAnimationFrame(step);
    };
    const timer = held > 0 ? setTimeout(begin, held) : undefined;
    if (timer === undefined) {
      begin();
    }
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [delayMs, durationMs, reducedMotion, value]);

  return reducedMotion || (value < shown && delayMs <= 0) ? value : shown;
}

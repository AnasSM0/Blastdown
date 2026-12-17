import { useEffect, useRef, useState } from "react";

const BASE_MS = 250;
const MAX_MS = 600;

/** Bigger gains count a little longer, never long enough to lag behind play. */
export function countUpDuration(gain: number): number {
  return Math.min(MAX_MS, BASE_MS + gain);
}

/** The number to show while it counts up to `value`. A new value continues from
 *  the number on screen and always lands exactly. A lower value, and every value
 *  under reduced motion, shows at once. */
export function useCountUp(
  value: number,
  { reducedMotion, startFrom = value }: { reducedMotion?: boolean; startFrom?: number },
): number {
  const [shown, setShown] = useState(startFrom);
  const shownRef = useRef(startFrom);

  useEffect(() => {
    const from = shownRef.current;
    const show = (next: number) => {
      shownRef.current = next;
      setShown(next);
    };
    if (from === value) {
      return;
    }
    const startedAt = Date.now();
    const durationMs = countUpDuration(value - from);
    const step = () => {
      const progress = Math.min(1, (Date.now() - startedAt) / durationMs);
      if (reducedMotion || value < from || progress === 1) {
        show(value);
        return;
      }
      const eased = 1 - (1 - progress) ** 3;
      show(Math.round(from + (value - from) * eased));
      frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion, value]);

  return reducedMotion || value < shown ? value : shown;
}

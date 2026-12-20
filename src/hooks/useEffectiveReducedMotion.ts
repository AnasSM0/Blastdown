import { useReducedMotion } from "./useReducedMotion";

/** Whether the player has asked for less motion. The screens read it here and
 *  hand it down, so a change in Settings or the pause menu takes effect at once
 *  for every animation gated on it.
 *
 *  It used to combine the phone's setting with a saved override. The phone is
 *  no longer followed (see `useReducedMotion`), so the two hooks now give the
 *  same answer; this name stays because the screens and their tests use it. */
export function useEffectiveReducedMotion(): boolean {
  return useReducedMotion();
}

import { useOptionalSettings } from "../state/SettingsProvider";

/** True when the player has asked the game for less motion. Every looping or
 *  large-transform animation must gate on this and fall back to a static
 *  equivalent (docs/ANIMATION_SPEC.md "Reduced motion — mandatory gating",
 *  BUILD_SPEC.md §19).
 *
 *  This is the game's own switch (Settings and the pause menu), not the phone's.
 *  Android has one "animations off" signal, shared by its accessibility switch,
 *  battery savers and developer options, and the owner's phone changed it when
 *  screen recording started and stopped: the candy effects came and went with
 *  it (DECISIONS 2026-12-20). A player who wants calm asks the game.
 *
 *  The saved setting can only be read asynchronously, so there is a window at
 *  startup where the answer is unknown. This hook reports `true` during that
 *  window: motion is withheld until it is known to be wanted, not assumed.
 *
 *  That default is deliberate and load-bearing, for two reasons.
 *
 *  Accessibility: guessing "motion allowed" and correcting a moment later
 *  animates at least one frame for a player who asked for no animation, and does
 *  it during the app's busiest moment.
 *
 *  Correctness on Android: the gated components omit `transform` entirely under
 *  reduced motion rather than animating to identity (the hardware-layer
 *  black-render trap, DECISIONS 2026-07-22). So a flip in this value changes the
 *  *presence* of a style prop, not just its value. Guessing wrong meant binding
 *  a native-driven transform and then REMOVING it a few hundred milliseconds
 *  later, and RN 0.86's Fabric renderer asserts on exactly that: a view with
 *  synchronous mount props whose committed `transform` is no longer an Array
 *  crashes in `SurfaceMountingManager.overridePropsReadableMap`. See
 *  `docs/debug/2026-07-28-fabric-consent-crash/crash-context.txt`.
 *
 *  Starting reduced makes the only startup transition the safe direction:
 *  ADDING a transform, which registers a well-formed Array before anything is
 *  animating it. Removal never happens at launch in either configuration. A
 *  change made later, from a switch, remounts the gated views (`motionKey`).
 *
 *  Outside the app's settings (a component test, a preview) there is nothing to
 *  wait for and nobody has asked for less, so motion is allowed. */
export function useReducedMotion(): boolean {
  const value = useOptionalSettings();
  if (!value) {
    return false;
  }
  return !value.loaded || value.settings.reducedMotionOverride === true;
}

import { useCallback, useMemo, useRef } from "react";
import * as Haptics from "expo-haptics";

import type { HapticPattern } from "../services/feedback";
import { HOVER_TICK_MIN_GAP_MS } from "../config/drag";
import { useOptionalSettings, useSettings } from "../state/SettingsProvider";

function runSafely(action: () => Promise<unknown> | void): void {
  try {
    const result = action();
    if (result && typeof (result as Promise<unknown>).catch === "function") {
      (result as Promise<unknown>).catch(() => {});
    }
  } catch {
    // Haptics are optional feedback; never let the native provider affect play.
  }
}

const NATIVE: Record<Exclude<HapticPattern, "none">, () => Promise<void>> = {
  selection: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  lightImpact: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  mediumImpact: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  heavyImpact: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
  warningLight: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  warningStrong: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  successStrong: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
  explosion: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  terminal: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
};

function playWhen(enabled: boolean, pattern: HapticPattern): void {
  if (!enabled || pattern === "none") return;
  runSafely(NATIVE[pattern]);
}

/** The only expo-haptics boundary. One semantic pattern maps to exactly one
 * native call, and the persisted setting gates it synchronously. */
export function useHaptics(): { play: (pattern: HapticPattern) => void } {
  const { settings, loaded } = useSettings();
  const enabled = loaded && settings.hapticsEnabled;
  const play = useCallback((pattern: HapticPattern) => playWhen(enabled, pattern), [enabled]);
  return useMemo(() => ({ play }), [play]);
}

/** A light tick, with no sound, when a dragged piece's landing locks onto a
 *  new spot. Ticks closer together than the minimum gap are dropped, never
 *  queued. Silent outside the app's settings (a component test, a preview). */
export function useHoverTick(): () => void {
  const settings = useOptionalSettings();
  const enabled = settings !== null && settings.loaded && settings.settings.hapticsEnabled;
  const lastRef = useRef(Number.NEGATIVE_INFINITY);
  return useCallback(() => {
    const now = Date.now();
    if (now - lastRef.current < HOVER_TICK_MIN_GAP_MS) return;
    lastRef.current = now;
    playWhen(enabled, "selection");
  }, [enabled]);
}

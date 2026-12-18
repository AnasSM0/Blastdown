import { useCallback } from "react";

import { useAnalytics } from "../services/analytics";
import type { PersistedSettings } from "../services/storage/schemas";
import { useSettings } from "../state/SettingsProvider";

export type SettingToggleKey = "soundEnabled" | "musicEnabled" | "hapticsEnabled" | "reducedMotion";

/** Saves one switch from Settings or the pause menu, and counts the change. */
export function useSettingToggle(): (key: SettingToggleKey, value: boolean) => void {
  const { updateSettings } = useSettings();
  const { track } = useAnalytics();
  return useCallback(
    (key, value) => {
      const patch: Partial<PersistedSettings> =
        key === "reducedMotion" ? { reducedMotionOverride: value } : { [key]: value };
      updateSettings(patch);
      // Setting name is an enumerated key; value is coerced to 0/1 — no free text.
      track({ name: "settings_changed", setting: key, value: value ? 1 : 0 });
    },
    [track, updateSettings],
  );
}

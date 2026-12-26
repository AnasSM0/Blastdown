import { useCallback, useMemo } from "react";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";

import { SettingsView } from "../src/components/SettingsScreen";
import { isDevelopmentBuild } from "../src/config/environment";
import { useEffectiveReducedMotion } from "../src/hooks/useEffectiveReducedMotion";
import { useSettingToggle } from "../src/hooks/useSettingToggle";
import { readRunningVersion } from "../src/services/updates";
import { useOptionalDaily } from "../src/state/DailyProvider";
import { useSettings } from "../src/state/SettingsProvider";
import { versionLines } from "../src/ui/versionCopy";

/** Settings route: persisted toggles plus tutorial replay. */
export default function SettingsScreen() {
  const router = useRouter();
  const { settings } = useSettings();
  const reducedMotion = useEffectiveReducedMotion();
  // One launch runs one version, so this cannot change while the screen is open.
  const version = useMemo(() => versionLines(readRunningVersion()), []);
  const daily = useOptionalDaily();
  const setReminder = daily?.setReminder;
  const handleReminder = useCallback(
    (on: boolean) => {
      void setReminder?.(on ? "on" : "off");
    },
    [setReminder],
  );

  const handleToggle = useSettingToggle();

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [router]);

  return (
    <>
      <SettingsView
        settings={settings}
        onToggle={handleToggle}
        onReplayTutorial={() => router.push("/tutorial")}
        onPrivacy={() => router.push("/privacy")}
        onFairPlay={() => router.push("/fair-play")}
        // Undefined outside a development build, so the row is absent rather
        // than present and inert. The route itself renders nothing there too —
        // see `app/dev-effects.tsx`.
        onEffectHarness={isDevelopmentBuild() ? () => router.push("/dev-effects") : undefined}
        onBack={handleBack}
        reducedMotion={reducedMotion}
        version={version}
        dailyReminder={
          daily ? { on: daily.reminder === "on", onChange: handleReminder } : undefined
        }
      />
      <StatusBar style="light" />
    </>
  );
}

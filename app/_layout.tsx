import { Stack } from "expo-router";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useMemo } from "react";

import { AdServiceProvider } from "../src/services/ads";
import { AnalyticsSessionTracker } from "../src/components/AnalyticsSessionTracker";
import { AppErrorBoundary } from "../src/components/ErrorBoundary";
import { ErrorReporterProvider } from "../src/services/diagnostics";
import { getDefaultReminderService } from "../src/services/reminder";
import { useReminderTapToHome } from "../src/hooks/useReminderTapToHome";
import { useWarmBetweenRunsAd } from "../src/hooks/useLeaveFinishedRun";
import { AudioServiceProvider } from "../src/services/audio";
import { createExpoAudioService } from "../src/services/audio/ExpoAudioService";
import { StorageServiceProvider } from "../src/services/storage";
import { DailyProvider } from "../src/state/DailyProvider";
import { GameSessionProvider } from "../src/state/GameSessionProvider";
import { ProfileProvider } from "../src/state/ProfileProvider";
import { SettingsProvider } from "../src/state/SettingsProvider";
import { StatisticsProvider } from "../src/state/StatisticsProvider";
import { ThemeProvider } from "../src/ui/ThemeProvider";
import { useAppFonts } from "../src/ui/fonts";
import { resolvePlaytestObserver } from "../src/dev/playtest/playtestEntry";

const PlaytestObserver = resolvePlaytestObserver();

function ReminderTapToHome() {
  useReminderTapToHome(getDefaultReminderService());
  return null;
}

/** Loads the advertisement between runs at start, once a run has finished. */
function BetweenRunsAdWarmUp() {
  useWarmBetweenRunsAd();
  return null;
}

export default function RootLayout() {
  // Loads approved fonts; the tree renders immediately with a system fallback
  // and never blocks startup if loading fails.
  useAppFonts();
  const audioService = useMemo(() => createExpoAudioService(), []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StorageServiceProvider>
          <ErrorReporterProvider>
            <StatisticsProvider>
              <AppErrorBoundary>
                <SettingsProvider>
                  <ProfileProvider>
                    <ThemeProvider>
                      <AudioServiceProvider service={audioService}>
                        <AdServiceProvider>
                          <DailyProvider>
                            <GameSessionProvider>
                              {PlaytestObserver ? <PlaytestObserver /> : null}
                              <AnalyticsSessionTracker />
                              <ReminderTapToHome />
                              <BetweenRunsAdWarmUp />
                              <Stack
                                screenOptions={{
                                  headerShown: false,
                                }}
                              />
                            </GameSessionProvider>
                          </DailyProvider>
                        </AdServiceProvider>
                      </AudioServiceProvider>
                    </ThemeProvider>
                  </ProfileProvider>
                </SettingsProvider>
              </AppErrorBoundary>
            </StatisticsProvider>
          </ErrorReporterProvider>
        </StorageServiceProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

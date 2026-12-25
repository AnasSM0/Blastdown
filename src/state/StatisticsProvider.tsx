import Constants from "expo-constants";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";

import { isDevelopmentBuild } from "../config/environment";
import { STATISTICS } from "../config/statistics";
import { AnalyticsServiceProvider } from "../services/analytics";
import { createStatisticsService, type StatisticsService } from "../services/statistics";
import { useStorageService, type StorageService } from "../services/storage";
import { readRunningVersion } from "../services/updates";

export type StatisticsChoice = { enabled: boolean; setEnabled: (enabled: boolean) => void };

const StatisticsChoiceContext = createContext<StatisticsChoice>({
  enabled: true,
  setEnabled: () => {},
});

/** Development builds and phones other than Android send nothing: without a
 *  key the service only keeps the player's choice. */
function createDefaultService(storage: StorageService): StatisticsService {
  const sends = !isDevelopmentBuild() && Platform.OS === "android";
  return createStatisticsService({
    storage,
    config: sends ? STATISTICS : { ...STATISTICS, projectKey: null },
    kind: Constants.expoConfig?.extra?.appEnv === "production" ? "release" : "test",
    build: readRunningVersion().build,
  });
}

/** Puts anonymous statistics behind the analytics seam and holds the player's
 *  choice about them. The game never waits for either. */
export function StatisticsProvider({ children }: { children: ReactNode }) {
  const storage = useStorageService();
  const [service] = useState(() => createDefaultService(storage));
  const [enabled, setEnabledState] = useState(() => service.isEnabled());

  useEffect(() => {
    void service.start().then(() => setEnabledState(service.isEnabled()));
  }, [service]);

  const setEnabled = useCallback(
    (next: boolean) => {
      setEnabledState(next);
      void service.setEnabled(next);
    },
    [service],
  );
  const choice = useMemo(() => ({ enabled, setEnabled }), [enabled, setEnabled]);

  return (
    <StatisticsChoiceContext.Provider value={choice}>
      <AnalyticsServiceProvider service={service}>{children}</AnalyticsServiceProvider>
    </StatisticsChoiceContext.Provider>
  );
}

/** The switch on the privacy screen. */
export function useStatisticsChoice(): StatisticsChoice {
  return useContext(StatisticsChoiceContext);
}

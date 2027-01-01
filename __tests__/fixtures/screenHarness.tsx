/**
 * The real providers around a screen, for tests that drive the game and
 * results routes the way the player does. Built after the 2027-01-01 hostile
 * playtest, whose proving tests used the same shape. The caller mocks
 * `expo-router` itself (jest.mock is hoisted per test file).
 */
import { act, render, waitFor } from "@testing-library/react-native";
import { useEffect, type ReactNode } from "react";

import type { GameState } from "../../src/domain/gameTypes";
import { AdServiceProvider } from "../../src/services/ads";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import {
  AnalyticsServiceProvider,
  createMemoryAnalyticsService,
} from "../../src/services/analytics";
import { AudioServiceProvider } from "../../src/services/audio";
import {
  STORAGE_KEYS,
  StorageServiceProvider,
  createMemoryStorageService,
} from "../../src/services/storage";
import type { MemoryStorageService } from "../../src/services/storage/StorageService";
import { defaultProfile, type PersistedProfile } from "../../src/services/storage/schemas";
import {
  GameSessionProvider,
  useGameSession,
  type GameSession,
} from "../../src/state/GameSessionProvider";
import {
  ProfileProvider,
  useProfile,
  type ProfileContextValue,
} from "../../src/state/ProfileProvider";
import { SettingsProvider } from "../../src/state/SettingsProvider";

export const SCREEN_NOW = 1_752_800_000_000;

export type Probe = { session: GameSession; profile: ProfileContextValue };

export async function mountApp(
  options: {
    ads?: AdService;
    profile?: Partial<PersistedProfile>;
    run?: GameState;
    storage?: MemoryStorageService;
  } = {},
) {
  const storage = options.storage ?? createMemoryStorageService();
  if (!storage.store.has(STORAGE_KEYS.profile)) {
    storage.seed(
      STORAGE_KEYS.profile,
      JSON.stringify({
        ...defaultProfile(SCREEN_NOW),
        totalRuns: 3,
        tutorialCompleted: true,
        ...options.profile,
      }),
    );
  }
  if (options.run) {
    storage.seed(
      STORAGE_KEYS.activeRun,
      JSON.stringify({ schemaVersion: 4, seq: 1, savedAt: SCREEN_NOW, state: options.run }),
    );
  }
  const analytics = createMemoryAnalyticsService();
  const ads = options.ads ?? createMockAdService();
  const probe: { current: Probe | null } = { current: null };
  function ProbeView() {
    const session = useGameSession();
    const profile = useProfile();
    useEffect(() => {
      probe.current = { session, profile };
    });
    return null;
  }
  const tree = (screen: ReactNode) => (
    <StorageServiceProvider service={storage}>
      <AnalyticsServiceProvider service={analytics}>
        <SettingsProvider>
          <AudioServiceProvider>
            <AdServiceProvider service={ads}>
              <ProfileProvider>
                <GameSessionProvider>
                  <ProbeView />
                  {screen}
                </GameSessionProvider>
              </ProfileProvider>
            </AdServiceProvider>
          </AudioServiceProvider>
        </SettingsProvider>
      </AnalyticsServiceProvider>
    </StorageServiceProvider>
  );
  const view = await render(tree(null));
  await waitFor(() => expect(probe.current?.session.hydrated).toBe(true));
  await waitFor(() => expect(probe.current?.profile.loaded).toBe(true));
  await act(async () => {});
  const p = (): Probe => {
    if (!probe.current) throw new Error("providers not mounted");
    return probe.current;
  };
  return {
    view,
    storage,
    analytics,
    ads,
    p,
    show: async (screen: ReactNode) => {
      await view.rerender(tree(screen));
      await act(async () => {});
    },
    /** Puts `screen` up without its own act, for a caller already in one. */
    rerender: (screen: ReactNode) => view.rerender(tree(screen)),
    savedProfile: (): PersistedProfile =>
      JSON.parse(storage.store.get(STORAGE_KEYS.profile) ?? "{}") as PersistedProfile,
  };
}

/** Make writes of `key` fail until the returned function is called. */
export function failWrites(storage: MemoryStorageService, key: string): () => void {
  const real = storage.setItem.bind(storage);
  storage.setItem = async (name: string, value: string) => {
    if (name === key) throw new Error("disk full");
    return real(name, value);
  };
  return () => {
    storage.setItem = real;
  };
}

/** Shows the game route only once the session holds a run for it, as the
 *  buttons that open it do. Since playtest finding F11 the route goes Home when
 *  opened without one, so tests that start the run after mounting wrap it. */
export function OnceRunHeld({ children }: { children: ReactNode }) {
  const { hydrated, hasActiveRun, loaded } = useGameSession();
  return hydrated && (hasActiveRun || loaded !== "normal") ? <>{children}</> : null;
}

/** Starts a fresh run once the saved run is known, as Home's PLAY does, then
 *  shows `children`. A saved unfinished run is opened instead. */
export function PlayFromHome({ children }: { children: ReactNode }) {
  const { hydrated, hasActiveRun, startNewRun } = useGameSession();
  useEffect(() => {
    if (hydrated && !hasActiveRun) startNewRun();
  }, [hasActiveRun, hydrated, startNewRun]);
  return hydrated && hasActiveRun ? <>{children}</> : null;
}

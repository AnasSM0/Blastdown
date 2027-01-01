import { act, render, renderHook, waitFor } from "@testing-library/react-native";
import { useEffect, type ComponentType, type ReactNode } from "react";

import type { ClockReading } from "../../../src/domain/daily/dateGuard";
import type { GameState } from "../../../src/domain/gameTypes";
import { AdServiceProvider } from "../../../src/services/ads/AdServiceProvider";
import { createMockAdService } from "../../../src/services/ads/MockAdService";
import type { AdService } from "../../../src/services/ads/types";
import { AnalyticsServiceProvider } from "../../../src/services/analytics/AnalyticsServiceProvider";
import {
  createMemoryAnalyticsService,
  type MemoryAnalyticsService,
} from "../../../src/services/analytics/MemoryAnalyticsService";
import type { ClockService } from "../../../src/services/clock/ClockService";
import type { ReminderService } from "../../../src/services/reminder/ReminderService";
import { AudioServiceProvider, createNoOpAudioService } from "../../../src/services/audio";
import { STORAGE_KEYS } from "../../../src/services/storage/keys";
import {
  createMemoryStorageService,
  type MemoryStorageService,
} from "../../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../../src/services/storage/StorageServiceProvider";
import {
  defaultProfile,
  parseDaily,
  type PersistedDaily,
} from "../../../src/services/storage/schemas";
import { DailyProvider, useDaily } from "../../../src/state/DailyProvider";
import { GameSessionProvider, useGameSession } from "../../../src/state/GameSessionProvider";
import { ProfileProvider, useProfile } from "../../../src/state/ProfileProvider";
import { SettingsProvider } from "../../../src/state/SettingsProvider";
import { legalMoves } from "./dailyTestPlayer";

export const HOUR = 3_600_000;
export const DEC_22_10H = Date.UTC(2026, 11, 22, 10, 0);

export type FakeClock = ClockService & { reading: ClockReading };

export function fakeClock(patch: Partial<ClockReading> = {}): FakeClock {
  const clock: FakeClock = {
    reading: {
      wallMs: DEC_22_10H,
      uptimeMs: HOUR,
      bootCount: 1,
      utcOffsetMinutes: 0,
      netMs: null,
      ...patch,
    },
    read: async () => clock.reading,
  };
  return clock;
}

export type FakeReminders = ReminderService & {
  /** What `requestPermission` answers. */
  grant: boolean;
  asked: number;
  /** Every list `replaceAll` was given, in order. */
  replaced: number[][];
};

export function fakeReminders(grant = true): FakeReminders {
  const reminders: FakeReminders = {
    grant,
    asked: 0,
    replaced: [],
    requestPermission: async () => {
      reminders.asked += 1;
      return reminders.grant;
    },
    replaceAll: async (times) => {
      reminders.replaced.push([...times]);
    },
  };
  return reminders;
}

export type Harness = {
  storage: MemoryStorageService;
  analytics: MemoryAnalyticsService;
  clock: FakeClock;
  ads: AdService;
  reminders: FakeReminders;
};

export function makeHarness(patch: Partial<Harness> = {}): Harness {
  return {
    storage: patch.storage ?? createMemoryStorageService(),
    analytics: patch.analytics ?? createMemoryAnalyticsService(),
    clock: patch.clock ?? fakeClock(),
    ads: patch.ads ?? createMockAdService(),
    reminders: patch.reminders ?? fakeReminders(),
  };
}

function useAll() {
  return { session: useGameSession(), daily: useDaily(), profile: useProfile() };
}

function noExtra(): null {
  return null;
}

export async function mountDaily(harness: Harness) {
  return mountDailyWith(harness, noExtra);
}

/** Mount the providers with `useExtra` called inside them, as a screen would. */
export async function mountDailyWith<T>(harness: Harness, useExtra: () => T) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StorageServiceProvider service={harness.storage}>
      <AnalyticsServiceProvider service={harness.analytics}>
        <ProfileProvider now={() => harness.clock.reading.wallMs}>
          <AdServiceProvider service={harness.ads}>
            <DailyProvider clock={harness.clock} reminders={harness.reminders}>
              <GameSessionProvider>{children}</GameSessionProvider>
            </DailyProvider>
          </AdServiceProvider>
        </ProfileProvider>
      </AnalyticsServiceProvider>
    </StorageServiceProvider>
  );
  const rendered = await renderHook(() => ({ ...useAll(), extra: useExtra() }), { wrapper });
  await waitFor(() => expect(rendered.result.current.profile.loaded).toBe(true));
  await waitFor(() => expect(rendered.result.current.session.hydrated).toBe(true));
  await waitFor(() => expect(rendered.result.current.daily.status).not.toBe("loading"));
  return rendered;
}

type Mounted = Awaited<ReturnType<typeof mountDaily>>;

/** Place `count` pieces with the first legal move each time. */
export async function placeSome(mounted: Mounted, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    const state = mounted.result.current.session.controller.state;
    const move = legalMoves(state)[0];
    await act(async () => {
      mounted.result.current.session.controller.place(move.handId, move);
    });
  }
}

/** Replay moves through the controller. */
export async function playMoves(
  mounted: Mounted,
  moves: readonly { handId: string; row: number; column: number }[],
): Promise<void> {
  for (const move of moves) {
    await act(async () => {
      mounted.result.current.session.controller.place(move.handId, move);
    });
  }
}

export function savedRun(
  storage: MemoryStorageService,
  key: "activeRun" | "dailyRun",
): GameState | null {
  const raw = storage.store.get(STORAGE_KEYS[key]);
  return raw ? (JSON.parse(raw) as { state: GameState }).state : null;
}

export function savedDaily(storage: MemoryStorageService): PersistedDaily {
  return parseDaily(storage.store.get(STORAGE_KEYS.daily) ?? null);
}

export function envelope(state: GameState): string {
  return JSON.stringify({ schemaVersion: 4, seq: 1, savedAt: state.lastUpdatedAt, state });
}

export type RouteRefs = {
  session: ReturnType<typeof useGameSession> | null;
  daily: ReturnType<typeof useDaily> | null;
};

function RouteProbe({ onUpdate }: { onUpdate: (next: RouteRefs) => void }) {
  const session = useGameSession();
  const daily = useDaily();
  useEffect(() => {
    onUpdate({ session, daily });
  });
  return null;
}

/** Mount the app's providers around a route screen, with a probe that keeps
 *  the latest session and Daily context. `before` runs inside the providers
 *  first, so a test can open a try before the screen mounts. */
export async function mountRoute(
  harness: Harness,
  Screen: ComponentType,
  options: { tutorialDone?: boolean } = {},
) {
  if (options.tutorialDone !== false) {
    harness.storage.seed(
      STORAGE_KEYS.profile,
      JSON.stringify({ ...defaultProfile(harness.clock.reading.wallMs), tutorialCompleted: true }),
    );
  }
  const refs: RouteRefs = { session: null, daily: null };
  const keep = (next: RouteRefs) => Object.assign(refs, next);
  const tree = (children: ReactNode) => (
    <StorageServiceProvider service={harness.storage}>
      <AnalyticsServiceProvider service={harness.analytics}>
        <SettingsProvider>
          <ProfileProvider now={() => harness.clock.reading.wallMs}>
            <AdServiceProvider service={harness.ads}>
              <AudioServiceProvider service={createNoOpAudioService()}>
                <DailyProvider clock={harness.clock} reminders={harness.reminders}>
                  <GameSessionProvider>{children}</GameSessionProvider>
                </DailyProvider>
              </AudioServiceProvider>
            </AdServiceProvider>
          </ProfileProvider>
        </SettingsProvider>
      </AnalyticsServiceProvider>
    </StorageServiceProvider>
  );
  const Gate = ({ open }: { open: boolean }) => (open ? <Screen /> : null);
  const view = await render(
    tree(
      <>
        <Gate open={false} />
        <RouteProbe onUpdate={keep} />
      </>,
    ),
  );
  await waitFor(() => expect(refs.session?.hydrated).toBe(true));
  await waitFor(() => expect(refs.daily?.status).not.toBe("loading"));
  const show = async () => {
    await view.rerender(
      tree(
        <>
          <Gate open />
          <RouteProbe onUpdate={keep} />
        </>,
      ),
    );
  };
  /** Take the screen away, keeping the providers (the player left it). */
  const hide = async () => {
    await view.rerender(
      tree(
        <>
          <Gate open={false} />
          <RouteProbe onUpdate={keep} />
        </>,
      ),
    );
  };
  return { view, refs, show, hide };
}

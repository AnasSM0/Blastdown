/**
 * Device playtest finding 16 (planner item D9, 2027-01-01): on Pause, the four
 * switches tapped in turn for five fast rounds; only sound ended flipped. This
 * checks the part the app owns: that quick changes of different settings
 * never overwrite each other, in memory or in storage. It passed on the code
 * as it was, so the fault was not reproduced here (see the ledger).
 */
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useSettingToggle } from "../../src/hooks/useSettingToggle";
import {
  AnalyticsServiceProvider,
  createMemoryAnalyticsService,
} from "../../src/services/analytics";
import {
  STORAGE_KEYS,
  StorageServiceProvider,
  createMemoryStorageService,
} from "../../src/services/storage";
import { parseSettings } from "../../src/services/storage/schemas";
import { SettingsProvider, useSettings } from "../../src/state/SettingsProvider";

const KEYS = ["soundEnabled", "musicEnabled", "hapticsEnabled", "reducedMotion"] as const;

describe("D9: fast switch changes", () => {
  it("five fast rounds over the four switches leave every one flipped, in memory and in storage", async () => {
    const storage = createMemoryStorageService();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StorageServiceProvider service={storage}>
        <AnalyticsServiceProvider service={createMemoryAnalyticsService()}>
          <SettingsProvider>{children}</SettingsProvider>
        </AnalyticsServiceProvider>
      </StorageServiceProvider>
    );
    const rendered = await renderHook(
      () => ({ toggle: useSettingToggle(), settings: useSettings() }),
      { wrapper },
    );
    await waitFor(() => expect(rendered.result.current.settings.loaded).toBe(true));
    const start = rendered.result.current.settings.settings;
    // What each switch shows, as a native switch flips itself on every tap.
    const shown = {
      soundEnabled: start.soundEnabled,
      musicEnabled: start.musicEnabled,
      hapticsEnabled: start.hapticsEnabled,
      reducedMotion: start.reducedMotionOverride ?? false,
    };

    await act(async () => {
      for (let round = 0; round < 5; round++) {
        for (const key of KEYS) {
          shown[key] = !shown[key];
          rendered.result.current.toggle(key, shown[key]);
        }
      }
    });
    await act(async () => {});

    const inMemory = rendered.result.current.settings.settings;
    const saved = parseSettings(storage.store.get(STORAGE_KEYS.settings) ?? null);
    for (const settings of [inMemory, saved]) {
      expect(settings.soundEnabled).toBe(!start.soundEnabled);
      expect(settings.musicEnabled).toBe(!start.musicEnabled);
      expect(settings.hapticsEnabled).toBe(!start.hapticsEnabled);
      expect(settings.reducedMotionOverride).toBe(!(start.reducedMotionOverride ?? false));
    }
  });

  it("the last change is the one saved even when storage finishes writes out of order", async () => {
    const storage = createMemoryStorageService();
    const realSet = storage.setItem.bind(storage);
    const held: (() => Promise<void>)[] = [];
    storage.setItem = (key: string, value: string) =>
      key === STORAGE_KEYS.settings
        ? new Promise<void>((resolve) => {
            held.push(() => realSet(key, value).then(resolve));
          })
        : realSet(key, value);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StorageServiceProvider service={storage}>
        <AnalyticsServiceProvider service={createMemoryAnalyticsService()}>
          <SettingsProvider>{children}</SettingsProvider>
        </AnalyticsServiceProvider>
      </StorageServiceProvider>
    );
    const rendered = await renderHook(
      () => ({ toggle: useSettingToggle(), settings: useSettings() }),
      { wrapper },
    );
    await waitFor(() => expect(rendered.result.current.settings.loaded).toBe(true));
    await act(async () => {
      rendered.result.current.toggle("musicEnabled", false);
      rendered.result.current.toggle("hapticsEnabled", false);
    });
    // Finish every write that has started, newest first, until none are left.
    await act(async () => {
      for (let round = 0; round < 10; round++) {
        while (held.length > 0) await held.pop()?.();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    });
    const saved = parseSettings(storage.store.get(STORAGE_KEYS.settings) ?? null);
    expect(saved.musicEnabled).toBe(false);
    expect(saved.hapticsEnabled).toBe(false);
  });
});

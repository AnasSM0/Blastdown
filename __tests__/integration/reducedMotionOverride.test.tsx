import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AccessibilityInfo } from "react-native";

import { useEffectiveReducedMotion } from "../../src/hooks/useEffectiveReducedMotion";
import { useReducedMotion } from "../../src/hooks/useReducedMotion";
import { createMemoryStorageService } from "../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
import type { MemoryStorageService } from "../../src/services/storage/StorageService";
import { defaultSettings } from "../../src/services/storage/schemas";
import { SettingsProvider, useSettings } from "../../src/state/SettingsProvider";

function wrapper(storage: MemoryStorageService) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <StorageServiceProvider service={storage}>
        <SettingsProvider>{children}</SettingsProvider>
      </StorageServiceProvider>
    );
  };
}

function seed(override: boolean | null): MemoryStorageService {
  const storage = createMemoryStorageService();
  storage.seed(
    "blastdown/settings/v1",
    JSON.stringify({ ...defaultSettings(), reducedMotionOverride: override }),
  );
  return storage;
}

function useHarness() {
  return { effective: useEffectiveReducedMotion(), settings: useSettings() };
}

/** The owner's phone reported "animations off" except while it recorded its
 *  screen, and the candy effects came and went with it (2026-12-20). Android has
 *  one signal for that, shared by battery savers and developer options, so the
 *  game no longer follows it: only its own switch reduces motion. */
describe("reduced motion is the game's own setting", () => {
  afterEach(() => jest.restoreAllMocks());

  it("keeps full motion when the phone says animations are off", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const { result } = await renderHook(() => useHarness(), { wrapper: wrapper(seed(null)) });
    await waitFor(() => expect(result.current.settings.loaded).toBe(true));
    expect(result.current.effective).toBe(false);
  });

  it("reduces motion when the player has switched it on", async () => {
    const { result } = await renderHook(() => useHarness(), { wrapper: wrapper(seed(true)) });
    await waitFor(() => expect(result.current.settings.loaded).toBe(true));
    expect(result.current.effective).toBe(true);
  });

  it("keeps full motion when the player has switched it off", async () => {
    const { result } = await renderHook(() => useHarness(), { wrapper: wrapper(seed(false)) });
    await waitFor(() => expect(result.current.settings.loaded).toBe(true));
    expect(result.current.effective).toBe(false);
  });

  it("follows the switch at once", async () => {
    const { result } = await renderHook(() => useHarness(), { wrapper: wrapper(seed(null)) });
    await waitFor(() => expect(result.current.settings.loaded).toBe(true));
    await waitFor(() => {
      result.current.settings.updateSettings({ reducedMotionOverride: true });
      expect(result.current.effective).toBe(true);
    });
  });

  it("gives every component the same answer as the screens", async () => {
    const { result } = await renderHook(
      () => ({ own: useReducedMotion(), effective: useEffectiveReducedMotion() }),
      { wrapper: wrapper(seed(true)) },
    );
    await waitFor(() => expect(result.current.effective).toBe(true));
    expect(result.current.own).toBe(true);
  });

  it("allows motion for a component drawn outside the app's settings", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const { result } = await renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
  });
});

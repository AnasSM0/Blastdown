import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import type { AdPace } from "../../src/domain/adPace";
import { useLeaveFinishedRun, useWarmBetweenRunsAd } from "../../src/hooks/useLeaveFinishedRun";
import { AdServiceProvider } from "../../src/services/ads";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { AnalyticsServiceProvider } from "../../src/services/analytics/AnalyticsServiceProvider";
import {
  createMemoryAnalyticsService,
  type MemoryAnalyticsService,
} from "../../src/services/analytics/MemoryAnalyticsService";
import { AudioServiceProvider } from "../../src/services/audio";
import {
  createNoOpAudioService,
  type RecordingAudioService,
} from "../../src/services/audio/NoOpAudioService";
import { STORAGE_KEYS } from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import {
  createMemoryStorageService,
  type MemoryStorageService,
} from "../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
import { ProfileProvider, useProfile } from "../../src/state/ProfileProvider";

const NOW = 1_752_800_000_000;
const LATER = NOW + 600_000;

/** The ad seam's calls, in order, around a mock that is otherwise the stand-in. */
function recordingAds(overrides: Partial<AdService> = {}) {
  const base = createMockAdService();
  const calls: string[] = [];
  const ads: AdService = {
    ...base,
    async requestConsent() {
      calls.push("consent");
    },
    async preloadInterstitial() {
      calls.push("preload");
    },
    async showInterstitial() {
      calls.push("show");
      return "shown";
    },
    ...overrides,
  };
  return { ads, calls };
}

function mount(
  pace: Partial<AdPace>,
  ads: AdService,
  audio: RecordingAudioService = createNoOpAudioService(),
  analytics: MemoryAnalyticsService = createMemoryAnalyticsService(),
) {
  const storage: MemoryStorageService = createMemoryStorageService();
  storage.seed(
    STORAGE_KEYS.profile,
    JSON.stringify({ ...defaultProfile(NOW), tutorialCompleted: true, ...pace }),
  );
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <StorageServiceProvider service={storage}>
        <AnalyticsServiceProvider service={analytics}>
          <ProfileProvider now={() => NOW}>
            <AudioServiceProvider service={audio}>
              <AdServiceProvider service={ads}>{children}</AdServiceProvider>
            </AudioServiceProvider>
          </ProfileProvider>
        </AnalyticsServiceProvider>
      </StorageServiceProvider>
    );
  }
  return renderHook(() => ({ leave: useLeaveFinishedRun(), profile: useProfile() }), {
    wrapper: Wrapper,
  });
}

describe("useLeaveFinishedRun", () => {
  let clock: jest.SpyInstance;
  beforeEach(() => {
    clock = jest.spyOn(Date, "now").mockReturnValue(LATER);
  });
  afterEach(() => clock.mockRestore());

  it("calls next at once when nothing is due", async () => {
    const { ads, calls } = recordingAds();
    const { result } = await mount({ finishedRuns: 1, nextAdAtRun: 2 }, ads);
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    const next = jest.fn();

    await act(async () => result.current.leave(next));

    await waitFor(() => expect(next).toHaveBeenCalledTimes(1));
    expect(calls).not.toContain("show");
  });

  it("asks consent before the first preload", async () => {
    const { ads, calls } = recordingAds();
    const { result } = await mount({ finishedRuns: 1, nextAdAtRun: 2 }, ads);
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    const next = jest.fn();

    await act(async () => result.current.leave(next));

    await waitFor(() => expect(next).toHaveBeenCalled());
    expect(calls.slice(0, 2)).toEqual(["consent", "preload"]);
  });

  it("shows the advertisement when due, records the pace and then calls next", async () => {
    const order: string[] = [];
    const { ads } = recordingAds({
      async showInterstitial() {
        order.push("show");
        return "shown";
      },
    });
    const audio = createNoOpAudioService();
    const analytics = createMemoryAnalyticsService();
    const { result } = await mount({ finishedRuns: 2, nextAdAtRun: 2 }, ads, audio, analytics);
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));

    await act(async () => result.current.leave(() => order.push("next")));

    await waitFor(() => expect(order).toEqual(["show", "next"]));
    expect(result.current.profile.profile).toMatchObject({
      finishedRuns: 2,
      nextAdAtRun: 4,
      lastFullScreenAdAt: LATER,
    });
    // Sound is held while the advertisement is on screen.
    expect(audio.lifecycleCalls).toEqual(["suspend", "resume"]);
    expect(analytics.byName("between_runs_ad")).toEqual([{ name: "between_runs_ad" }]);
  });

  it("calls next at once when the advertisement is not ready and leaves it due", async () => {
    const { ads } = recordingAds({ showInterstitial: async () => "unavailable" });
    const analytics = createMemoryAnalyticsService();
    const { result } = await mount(
      { finishedRuns: 2, nextAdAtRun: 2 },
      ads,
      createNoOpAudioService(),
      analytics,
    );
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    const next = jest.fn();

    await act(async () => result.current.leave(next));

    await waitFor(() => expect(next).toHaveBeenCalledTimes(1));
    expect(result.current.profile.profile).toMatchObject({
      nextAdAtRun: 2,
      lastFullScreenAdAt: 0,
    });
    expect(analytics.count("between_runs_ad")).toBe(0);
  });

  it("shows none within two minutes of the last full-screen advertisement", async () => {
    const { ads, calls } = recordingAds();
    const { result } = await mount(
      { finishedRuns: 2, nextAdAtRun: 2, lastFullScreenAdAt: LATER - 60_000 },
      ads,
    );
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    const next = jest.fn();

    await act(async () => result.current.leave(next));

    await waitFor(() => expect(next).toHaveBeenCalledTimes(1));
    expect(calls).not.toContain("show");
  });

  it("calls next when the ad service throws", async () => {
    const { ads } = recordingAds({
      requestConsent: () => Promise.reject(new Error("consent failed")),
    });
    const { result } = await mount({ finishedRuns: 2, nextAdAtRun: 2 }, ads);
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    const next = jest.fn();

    await act(async () => result.current.leave(next));

    await waitFor(() => expect(next).toHaveBeenCalledTimes(1));
  });

  it("calls next exactly once", async () => {
    const audio = createNoOpAudioService();
    const { ads } = recordingAds({
      showInterstitial: () => Promise.reject(new Error("show failed")),
    });
    const { result } = await mount({ finishedRuns: 2, nextAdAtRun: 2 }, ads, audio);
    await waitFor(() => expect(result.current.profile.loaded).toBe(true));
    const next = jest.fn();

    await act(async () => result.current.leave(next));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(next).toHaveBeenCalledTimes(1);
    // Sound comes back even when the advertisement fails.
    expect(audio.lifecycleCalls).toEqual(["suspend", "resume"]);
  });
});

describe("useWarmBetweenRunsAd", () => {
  function mountWarm(pace: Partial<AdPace>) {
    const { ads, calls } = recordingAds();
    const storage = createMemoryStorageService();
    storage.seed(STORAGE_KEYS.profile, JSON.stringify({ ...defaultProfile(NOW), ...pace }));
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <StorageServiceProvider service={storage}>
          <ProfileProvider now={() => NOW}>
            <AdServiceProvider service={ads}>{children}</AdServiceProvider>
          </ProfileProvider>
        </StorageServiceProvider>
      );
    }
    const view = renderHook(
      () => {
        useWarmBetweenRunsAd();
        return useProfile();
      },
      { wrapper: Wrapper },
    );
    return { view, calls };
  }

  it("loads the advertisement at app start once a run has finished, without asking consent", async () => {
    const { view, calls } = mountWarm({ finishedRuns: 1 });
    const { result } = await view;
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await waitFor(() => expect(calls).toEqual(["preload"]));
  });

  it("loads nothing before the first finished run", async () => {
    const { view, calls } = mountWarm({ finishedRuns: 0 });
    const { result } = await view;
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(calls).toEqual([]);
  });
});

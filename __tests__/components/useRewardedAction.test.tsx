import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { AdServiceProvider } from "../../src/services/ads/AdServiceProvider";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService, RewardedResult, RewardedShowOptions } from "../../src/services/ads/types";
import { useRewardedAction } from "../../src/hooks/useRewardedAction";
import { STORAGE_KEYS } from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import { createMemoryStorageService } from "../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
import { ProfileProvider, useProfile } from "../../src/state/ProfileProvider";

function wrapperFor(service: AdService) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <AdServiceProvider service={service}>{children}</AdServiceProvider>;
  };
}

describe("useRewardedAction", () => {
  it("runs onEarned exactly once on an earned reward", async () => {
    const service = createMockAdService({ rewarded: { rewarded_freeze: "earned" } });
    const onEarned = jest.fn();
    const { result } = await renderHook(() => useRewardedAction(), {
      wrapper: wrapperFor(service),
    });

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.run("rewarded_freeze", onEarned);
    });

    expect(outcome).toBe("earned");
    expect(onEarned).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(false);
  });

  it.each(["closed", "unavailable", "error"] as const)(
    "never calls onEarned on a %s result",
    async (outcome) => {
      const service = createMockAdService({ rewarded: { rewarded_defuse: outcome } });
      const onEarned = jest.fn();
      const { result } = await renderHook(() => useRewardedAction(), {
        wrapper: wrapperFor(service),
      });

      let got: string | undefined;
      await act(async () => {
        got = await result.current.run("rewarded_defuse", onEarned);
      });

      expect(got).toBe(outcome);
      expect(onEarned).not.toHaveBeenCalled();
    },
  );

  it("ignores a duplicate request while one is in flight (single-flight)", async () => {
    // A service whose show we can resolve on demand, to overlap two calls.
    let resolveShow: (() => void) | undefined;
    const service: AdService = {
      preloadRewarded: async () => {},
      showPrivacyOptions: async () => "not-required",
      requestConsent: async () => {},
      preloadInterstitial: async () => {},
      showInterstitial: async () => "unavailable",
      showRewarded: () =>
        new Promise((resolve) => {
          resolveShow = () => resolve("earned");
        }),
    };
    const onEarned = jest.fn();
    const { result } = await renderHook(() => useRewardedAction(), {
      wrapper: wrapperFor(service),
    });

    let firstOutcome: Promise<string>;
    let secondOutcome: string | undefined;
    await act(async () => {
      firstOutcome = result.current.run("rewarded_freeze", onEarned);
      // Second call while the first is still pending: rejected as a no-op.
      secondOutcome = await result.current.run("rewarded_freeze", onEarned);
    });
    expect(secondOutcome).toBe("error");

    await act(async () => {
      resolveShow?.();
      await firstOutcome;
    });
    // Only the first, genuine earn fired the callback.
    expect(onEarned).toHaveBeenCalledTimes(1);
  });

  it("awaits the active-run flush before opening rewarded native UI", async () => {
    let releaseFlush: (() => void) | undefined;
    const flushGate = new Promise<void>((resolve) => {
      releaseFlush = resolve;
    });
    const order: string[] = [];
    const service: AdService = {
      preloadRewarded: async () => {},
      showPrivacyOptions: async () => "not-required",
      requestConsent: async () => {},
      preloadInterstitial: async () => {},
      showInterstitial: async () => "unavailable",
      showRewarded: async () => {
        order.push("show");
        return "earned";
      },
    };
    const beforeShow = jest.fn(async () => {
      order.push("flush-start");
      await flushGate;
      order.push("flush-end");
    });
    const afterShow = jest.fn(() => {
      order.push("restore");
    });
    const { result } = await renderHook(() => useRewardedAction({ beforeShow, afterShow }), {
      wrapper: wrapperFor(service),
    });

    let outcome: Promise<string> | undefined;
    await act(async () => {
      outcome = result.current.run("rewarded_freeze", jest.fn());
      await Promise.resolve();
    });
    expect(order).toEqual(["flush-start"]);

    await act(async () => {
      releaseFlush?.();
      await outcome;
    });

    expect(beforeShow).toHaveBeenCalledTimes(1);
    expect(afterShow).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["flush-start", "flush-end", "show", "restore"]);
  });

  it("restores lifecycle resources when rewarded native UI throws", async () => {
    const service: AdService = {
      preloadRewarded: async () => {},
      showPrivacyOptions: async () => "not-required",
      requestConsent: async () => {},
      preloadInterstitial: async () => {},
      showInterstitial: async () => "unavailable",
      showRewarded: async () => {
        throw new Error("native overlay failed");
      },
    };
    const afterShow = jest.fn();
    const { result } = await renderHook(() => useRewardedAction({ afterShow }), {
      wrapper: wrapperFor(service),
    });

    await act(async () => {
      await expect(result.current.run("rewarded_freeze", jest.fn())).resolves.toBe("error");
    });

    expect(afterShow).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(false);
  });

  // Retest leftover R2 (2027-01-01): the run-end panel's exits ignored taps
  // for up to six seconds while CONTINUE looked for its advertisement. The
  // request can now be given up while it waits, never once it is shown.
  describe("giving up a request that is still waiting", () => {
    function heldAds() {
      const shows: {
        options: RewardedShowOptions;
        answer: (result: RewardedResult) => void;
      }[] = [];
      const service: AdService = {
        ...createMockAdService(),
        showRewarded: (_placement, options = {}) =>
          new Promise<RewardedResult>((resolve) => {
            shows.push({ options, answer: resolve });
          }),
      };
      return { service, shows };
    }

    it("releases the gate at once, is no longer wanted and answers unavailable", async () => {
      const { service, shows } = heldAds();
      const afterShow = jest.fn();
      const apply = jest.fn(() => true);
      const { result } = await renderHook(() => useRewardedAction({ afterShow }), {
        wrapper: wrapperFor(service),
      });
      let outcome: Promise<RewardedResult> = Promise.resolve("error");
      await act(async () => {
        outcome = result.current.run("rewarded_continue", { apply });
      });
      expect(result.current.pending).toBe(true);
      expect(result.current.waitingFor).toBe("rewarded_continue");

      let gaveUp = false;
      await act(async () => {
        gaveUp = result.current.giveUp();
      });
      expect(gaveUp).toBe(true);
      expect(result.current.pending).toBe(false);
      expect(result.current.waitingFor).toBeNull();
      expect(afterShow).toHaveBeenCalledTimes(1);
      expect(shows[0].options.stillWanted?.()).toBe(false);
      await expect(outcome).resolves.toBe("unavailable");

      // The late answer changes nothing.
      await act(async () => {
        shows[0].answer("unavailable");
      });
      expect(apply).not.toHaveBeenCalled();
      expect(afterShow).toHaveBeenCalledTimes(1);
    });

    it("does nothing once the advertisement is being shown", async () => {
      const { service, shows } = heldAds();
      const { result } = await renderHook(() => useRewardedAction(), {
        wrapper: wrapperFor(service),
      });
      let outcome: Promise<RewardedResult> = Promise.resolve("error");
      await act(async () => {
        outcome = result.current.run("rewarded_continue", { apply: () => true });
      });
      await act(async () => {
        shows[0].options.onShowing?.();
      });
      expect(result.current.waitingFor).toBeNull();

      let gaveUp = true;
      await act(async () => {
        gaveUp = result.current.giveUp();
      });
      expect(gaveUp).toBe(false);
      expect(result.current.pending).toBe(true);
      expect(shows[0].options.stillWanted?.()).toBe(true);
      await act(async () => {
        shows[0].answer("closed");
        await outcome;
      });
      expect(result.current.pending).toBe(false);
    });

    it("given up while the run is still being saved, it never asks for the advertisement", async () => {
      const { service, shows } = heldAds();
      let saved: () => void = () => {};
      const beforeShow = () =>
        new Promise<void>((resolve) => {
          saved = resolve;
        });
      const { result } = await renderHook(() => useRewardedAction({ beforeShow }), {
        wrapper: wrapperFor(service),
      });
      let outcome: Promise<RewardedResult> = Promise.resolve("error");
      await act(async () => {
        outcome = result.current.run("rewarded_continue", { apply: () => true });
      });
      await act(async () => {
        result.current.giveUp();
      });
      await act(async () => {
        saved();
        await outcome;
      });
      expect(shows).toHaveLength(0);
    });

    // Review of the retest leftovers, Important 1: the game's save step ends
    // by silencing the sound for the advertisement; given up during the save,
    // the sound must come back once the save is done.
    it("given up during the save, what the save step silenced is restored after it", async () => {
      const { service } = heldAds();
      let silenced = false;
      let saved: () => void = () => {};
      const beforeShow = async () => {
        await new Promise<void>((resolve) => {
          saved = resolve;
        });
        silenced = true;
      };
      const afterShow = () => {
        silenced = false;
      };
      const { result } = await renderHook(
        () => useRewardedAction({ beforeShow, afterShow }),
        { wrapper: wrapperFor(service) },
      );
      await act(async () => {
        void result.current.run("rewarded_continue", { apply: () => true });
      });
      await act(async () => {
        result.current.giveUp();
      });
      await act(async () => {
        saved();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(silenced).toBe(false);
    });

    it("a request begun after it keeps the gate when the given-up one settles", async () => {
      const { service, shows } = heldAds();
      const { result } = await renderHook(() => useRewardedAction(), {
        wrapper: wrapperFor(service),
      });
      await act(async () => {
        void result.current.run("rewarded_continue", { apply: () => true });
      });
      await act(async () => {
        result.current.giveUp();
      });
      let second: Promise<RewardedResult> = Promise.resolve("error");
      await act(async () => {
        second = result.current.run("rewarded_freeze", { apply: () => true });
      });
      expect(result.current.pending).toBe(true);

      await act(async () => {
        shows[0].answer("unavailable");
      });
      expect(result.current.pending).toBe(true);
      expect(result.current.waitingFor).toBe("rewarded_freeze");

      await act(async () => {
        shows[1].answer("closed");
        await second;
      });
      expect(result.current.pending).toBe(false);
    });
  });

  describe("the pace of advertisements between runs (stage 4a)", () => {
    const NOW = 1_752_800_000_000;
    const LATER = NOW + 600_000;
    let clock: jest.SpyInstance;
    beforeEach(() => {
      clock = jest.spyOn(Date, "now").mockReturnValue(LATER);
    });
    afterEach(() => clock.mockRestore());

    function withProfile(service: AdService) {
      const storage = createMemoryStorageService();
      storage.seed(STORAGE_KEYS.profile, JSON.stringify(defaultProfile(NOW)));
      return function Wrapper({ children }: { children: ReactNode }) {
        return (
          <StorageServiceProvider service={storage}>
            <ProfileProvider now={() => NOW}>
              <AdServiceProvider service={service}>{children}</AdServiceProvider>
            </ProfileProvider>
          </StorageServiceProvider>
        );
      };
    }

    it("a reward advertisement watched to the end starts the two-minute gap", async () => {
      const service = createMockAdService({ rewarded: { rewarded_freeze: "earned" } });
      const { result } = await renderHook(
        () => ({ reward: useRewardedAction(), profile: useProfile() }),
        { wrapper: withProfile(service) },
      );
      await act(async () => {
        await result.current.reward.run("rewarded_freeze", jest.fn());
      });

      expect(result.current.profile.profile.lastFullScreenAdAt).toBe(LATER);
    });

    // Owner decision of 2027-01-01, "Only watched ads count": one closed
    // early changes nothing, so the advertisement between runs still shows
    // when due.
    it("a reward advertisement closed before its reward leaves the gap alone", async () => {
      const service = createMockAdService({ rewarded: { rewarded_freeze: "closed" } });
      const { result } = await renderHook(
        () => ({ reward: useRewardedAction(), profile: useProfile() }),
        { wrapper: withProfile(service) },
      );
      await act(async () => {
        await result.current.reward.run("rewarded_freeze", jest.fn());
      });

      expect(result.current.profile.profile.lastFullScreenAdAt).toBe(0);
    });

    it("a reward earned before the show then failed still starts the gap", async () => {
      const base = createMockAdService();
      const service: AdService = {
        ...base,
        async showRewarded(_placement, options) {
          options?.onEarned?.();
          return "error";
        },
      };
      const { result } = await renderHook(
        () => ({ reward: useRewardedAction(), profile: useProfile() }),
        { wrapper: withProfile(service) },
      );
      await act(async () => {
        await result.current.reward.run("rewarded_freeze", jest.fn());
      });

      expect(result.current.profile.profile.lastFullScreenAdAt).toBe(LATER);
    });

    // Retest leftover R4 (2027-01-01): the app killed after "Reward granted"
    // but before the close kept the reward and lost the gap, so an
    // advertisement between runs came a minute later.
    it("the gap starts at the earned event and is saved then; the close moves it later", async () => {
      const storage = createMemoryStorageService();
      storage.seed(STORAGE_KEYS.profile, JSON.stringify(defaultProfile(NOW)));
      let earn: () => void = () => {};
      let close: (result: "earned") => void = () => {};
      const service: AdService = {
        ...createMockAdService(),
        showRewarded: (_placement, options = {}) =>
          new Promise((resolve) => {
            earn = () => options.onEarned?.();
            close = resolve;
          }),
      };
      function Wrapper({ children }: { children: ReactNode }) {
        return (
          <StorageServiceProvider service={storage}>
            <ProfileProvider now={() => NOW}>
              <AdServiceProvider service={service}>{children}</AdServiceProvider>
            </ProfileProvider>
          </StorageServiceProvider>
        );
      }
      const { result } = await renderHook(
        () => ({ reward: useRewardedAction(), profile: useProfile() }),
        { wrapper: Wrapper },
      );
      let shown: Promise<unknown> = Promise.resolve();
      await act(async () => {
        shown = result.current.reward.run("rewarded_freeze", { apply: () => true });
      });
      await act(async () => {
        earn();
      });

      // The app may die here: the gap's start is already saved.
      expect(result.current.profile.profile.lastFullScreenAdAt).toBe(LATER);
      const saved = JSON.parse((await storage.getItem(STORAGE_KEYS.profile)) ?? "{}") as {
        lastFullScreenAdAt?: number;
      };
      expect(saved.lastFullScreenAdAt).toBe(LATER);

      clock.mockReturnValue(LATER + 30_000);
      await act(async () => {
        close("earned");
        await shown;
      });
      expect(result.current.profile.profile.lastFullScreenAdAt).toBe(LATER + 30_000);
    });

    it.each(["unavailable", "error"] as const)(
      "a reward advertisement that was not shown leaves the gap alone (%s)",
      async (outcome) => {
        const service = createMockAdService({ rewarded: { rewarded_freeze: outcome } });
        const { result } = await renderHook(
          () => ({ reward: useRewardedAction(), profile: useProfile() }),
          { wrapper: withProfile(service) },
        );
        await act(async () => {
          await result.current.reward.run("rewarded_freeze", jest.fn());
        });

        expect(result.current.profile.profile.lastFullScreenAdAt).toBe(0);
      },
    );
  });
});

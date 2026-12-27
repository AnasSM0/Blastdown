import { createMockAdService } from "../../src/services/ads/MockAdService";
import { REWARD_PLACEMENTS } from "../../src/services/ads/placements";

describe("createMockAdService", () => {
  it("publishes only the approved rewarded placements: Freeze, Defuse, Undo, Streak Restore and Continue", () => {
    expect(REWARD_PLACEMENTS).toEqual({
      freeze: "rewarded_freeze",
      defuse: "rewarded_defuse",
      undo: "rewarded_undo",
      streakRestore: "rewarded_streak_restore",
      continue: "rewarded_continue",
    });
  });

  it("shows the advertisement between runs at once and counts it", async () => {
    const service = createMockAdService();
    await service.requestConsent();
    await service.preloadInterstitial();
    expect(await service.showInterstitial()).toBe("shown");
    expect(await service.showInterstitial()).toBe("shown");
    expect(service.shownInterstitials).toBe(2);
  });

  it("can script the advertisement between runs as not ready, and then counts nothing", async () => {
    const service = createMockAdService({ interstitial: "unavailable" });
    expect(await service.showInterstitial()).toBe("unavailable");
    expect(service.shownInterstitials).toBe(0);
  });

  it("earns by default and records every show", async () => {
    const service = createMockAdService();
    expect(await service.showRewarded("rewarded_freeze")).toBe("earned");
    expect(await service.showRewarded("rewarded_defuse")).toBe("earned");
    expect(service.shown).toEqual(["rewarded_freeze", "rewarded_defuse"]);
  });

  it("honors a fixed per-placement result", async () => {
    const service = createMockAdService({ rewarded: { rewarded_freeze: "closed" } });
    expect(await service.showRewarded("rewarded_freeze")).toBe("closed");
    expect(await service.showRewarded("rewarded_freeze")).toBe("closed");
  });

  it("uses defaultRewarded for unscripted placements", async () => {
    const service = createMockAdService({ defaultRewarded: "unavailable" });
    expect(await service.showRewarded("rewarded_freeze")).toBe("unavailable");
  });

  it("consumes a scripted queue then repeats the last entry", async () => {
    const service = createMockAdService({
      rewarded: { rewarded_defuse: ["error", "earned"] },
    });
    expect(await service.showRewarded("rewarded_defuse")).toBe("error");
    expect(await service.showRewarded("rewarded_defuse")).toBe("earned");
    expect(await service.showRewarded("rewarded_defuse")).toBe("earned");
  });
});

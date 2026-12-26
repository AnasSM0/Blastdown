import { EMPTY_STREAK } from "../../../src/domain/daily/streak";
import { loadDaily, saveDaily } from "../../../src/services/storage/dailyStorage";
import { STORAGE_KEYS } from "../../../src/services/storage/keys";
import { createMemoryStorageService } from "../../../src/services/storage/StorageService";
import {
  defaultDaily,
  parseDaily,
  type PersistedDaily,
} from "../../../src/services/storage/schemas";

function record(patch: Partial<PersistedDaily> = {}): PersistedDaily {
  return { ...defaultDaily(), ...patch };
}

describe("the saved Daily record", () => {
  it("uses its own keys", () => {
    expect(STORAGE_KEYS.daily).toBe("blastdown/daily/v1");
    expect(STORAGE_KEYS.dailyRun).toBe("blastdown/daily-run/v1");
  });

  it("starts empty", () => {
    expect(defaultDaily()).toEqual({
      schemaVersion: 1,
      results: {},
      streak: EMPTY_STREAK,
      guard: defaultDaily().guard,
      reminder: "unasked",
    });
    expect(parseDaily(null)).toEqual(defaultDaily());
    expect(parseDaily("not json")).toEqual(defaultDaily());
    expect(parseDaily("[]")).toEqual(defaultDaily());
  });

  it("round-trips through storage", async () => {
    const storage = createMemoryStorageService();
    const saved = record({
      results: { "2026-12-22": { score: 2700, stars: 1, finished: true, allPlaced: true } },
      streak: {
        count: 3,
        lastFinishedDate: "2026-12-22",
        longest: 5,
        bridgedThrough: null,
        held: null,
      },
      reminder: "on",
    });
    await saveDaily(storage, saved);
    expect(await loadDaily(storage)).toEqual(saved);
  });

  it("keeps the results when the streak is damaged", () => {
    const results = {
      "2026-12-22": { score: 10, stars: 0 as const, finished: true, allPlaced: false },
    };
    const parsed = parseDaily(
      JSON.stringify({ ...record({ results }), streak: { count: "lots" } }),
    );
    expect(parsed.results).toEqual(results);
    expect(parsed.streak).toEqual(EMPTY_STREAK);
  });

  it("drops a damaged result alone", () => {
    const parsed = parseDaily(
      JSON.stringify({
        ...record(),
        results: {
          "2026-12-22": { score: 10, stars: 0, finished: true, allPlaced: false },
          "2026-12-23": { score: -4, stars: 0, finished: true, allPlaced: false },
          "2026-12-24": { score: 10, stars: 5, finished: true, allPlaced: false },
          tomorrow: { score: 10, stars: 0, finished: true, allPlaced: false },
        },
      }),
    );
    expect(Object.keys(parsed.results)).toEqual(["2026-12-22"]);
  });

  it("never keeps a negative or fractional count", () => {
    const bad = (streak: object) =>
      parseDaily(JSON.stringify({ ...record(), streak: { ...EMPTY_STREAK, ...streak } })).streak;
    expect(bad({ count: -1 })).toEqual(EMPTY_STREAK);
    expect(bad({ count: 1.5, lastFinishedDate: "2026-12-22" })).toEqual(EMPTY_STREAK);
    expect(bad({ longest: -2 })).toEqual(EMPTY_STREAK);
  });

  it("falls back to unasked for an unknown reminder choice", () => {
    expect(parseDaily(JSON.stringify({ ...record(), reminder: "maybe" })).reminder).toBe("unasked");
  });

  it("drops results more than 400 days before the newest when it writes", async () => {
    const storage = createMemoryStorageService();
    const result = { score: 1, stars: 0 as const, finished: true, allPlaced: true };
    await saveDaily(
      storage,
      record({
        results: {
          // 401 days before the newest: dropped.
          "2025-11-16": result,
          // 400 days before the newest: kept.
          "2025-11-17": result,
          "2026-10-01": result,
          "2026-12-22": result,
        },
      }),
    );
    expect(Object.keys((await loadDaily(storage)).results).sort()).toEqual([
      "2025-11-17",
      "2026-10-01",
      "2026-12-22",
    ]);
  });
});

describe("the saved date guard", () => {
  it("round-trips", () => {
    const guard = {
      latestDate: "2026-12-22",
      anchor: {
        timeMs: 1_797_900_000_000,
        uptimeMs: 3_600_000,
        bootCount: 7,
        wallMs: 1_797_900_060_000,
        fromInternet: true,
      },
    };
    expect(parseDaily(JSON.stringify({ ...defaultDaily(), guard })).guard).toEqual(guard);
  });

  it("round-trips an anchor without time since switched on or boot count", () => {
    const guard = {
      latestDate: "2026-12-22",
      anchor: {
        timeMs: 1_797_900_000_000,
        uptimeMs: null,
        bootCount: null,
        wallMs: 1_797_900_000_000,
        fromInternet: false,
      },
    };
    expect(parseDaily(JSON.stringify({ ...defaultDaily(), guard })).guard).toEqual(guard);
  });

  // (m) A guard saved by the first version keeps its latest date and starts
  // without an anchor.
  it("loads a first-version guard with its latest date and no anchor", () => {
    const guard = {
      latestDate: "2026-12-22",
      lastWallMs: 1_797_900_000_000,
      lastUptimeMs: 3_600_000,
      confirmed: { netMs: 1_797_900_000_000, uptimeMs: 3_600_000 },
    };
    expect(parseDaily(JSON.stringify({ ...defaultDaily(), guard })).guard).toEqual({
      latestDate: "2026-12-22",
      anchor: null,
    });
  });

  it("drops a damaged anchor and keeps the latest date", () => {
    const guard = { latestDate: "2026-12-22", anchor: { timeMs: "soon" } };
    expect(parseDaily(JSON.stringify({ ...defaultDaily(), guard })).guard).toEqual({
      latestDate: "2026-12-22",
      anchor: null,
    });
  });

  it("starts again when damaged, keeping the rest", () => {
    const parsed = parseDaily(
      JSON.stringify({ ...defaultDaily(), reminder: "on", guard: { latestDate: "soon" } }),
    );
    expect(parsed.guard).toEqual(defaultDaily().guard);
    expect(parsed.guard.latestDate).toBeNull();
    expect(parsed.reminder).toBe("on");
  });
});

import {
  defaultProfile,
  parseProfile,
  PROFILE_SCHEMA_VERSION,
} from "../../src/services/storage/schemas";

describe("profile theme-ownership migration", () => {
  it("defaults to owning only Reactor", () => {
    expect(defaultProfile(0).unlockedThemeIds).toEqual(["neon-reactor"]);
    expect(PROFILE_SCHEMA_VERSION).toBe(3);
  });

  it("migrates a v1 profile forward, keeping Bolts and stats", () => {
    const v1 = JSON.stringify({
      schemaVersion: 1,
      bestScore: 4200,
      bolts: 1250,
      totalRuns: 12,
      piecesPlaced: 300,
      linesCleared: 45,
      piecesDefused: 9,
      explosions: 3,
      rubbleCleared: 7,
      bestCombo: 5,
      revivesUsed: 1,
      tutorialCompleted: true,
      createdAt: 100,
      updatedAt: 200,
    });
    const migrated = parseProfile(v1, 999);
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.bolts).toBe(1250);
    expect(migrated.classicBestScore).toBe(4200);
    expect(migrated.bestScore).toBe(0);
    expect(migrated.tutorialCompleted).toBe(true);
    // No ownership in v1 -> defaults to Reactor.
    expect(migrated.unlockedThemeIds).toEqual(["neon-reactor"]);
  });

  it("preserves valid v2 ownership", () => {
    const v2 = JSON.stringify({
      ...defaultProfile(0),
      bolts: 300,
      unlockedThemeIds: ["neon-reactor", "arctic", "void"],
    });
    const parsed = parseProfile(v2, 0);
    expect(parsed.unlockedThemeIds).toEqual(["neon-reactor", "arctic", "void"]);
    expect(parsed.bolts).toBe(300);
  });

  it("recovers from corrupt ownership data safely", () => {
    const corrupt = JSON.stringify({
      ...defaultProfile(0),
      unlockedThemeIds: ["nope", "arctic", "arctic", 42, null],
    });
    const parsed = parseProfile(corrupt, 0);
    // Unknown/duplicate/non-string dropped; Reactor guaranteed present.
    expect(parsed.unlockedThemeIds).toEqual(["neon-reactor", "arctic"]);
  });

  it("a profile saved before this stage loads with the initial pace", () => {
    const saved = { ...defaultProfile(100), bestScore: 815, totalRuns: 3 } as Record<
      string,
      unknown
    >;
    delete saved.finishedRuns;
    delete saved.nextAdAtRun;
    delete saved.lastFullScreenAdAt;

    const loaded = parseProfile(JSON.stringify(saved), 999);

    expect(loaded.bestScore).toBe(815);
    expect(loaded.totalRuns).toBe(3);
    expect(loaded.finishedRuns).toBe(0);
    expect(loaded.nextAdAtRun).toBe(2);
    expect(loaded.lastFullScreenAdAt).toBe(0);
  });

  it("a damaged pace value falls back to its default and keeps the rest", () => {
    const saved = {
      ...defaultProfile(100),
      bestScore: 815,
      finishedRuns: -3,
      nextAdAtRun: 2.5,
      lastFullScreenAdAt: "soon",
    };

    const loaded = parseProfile(JSON.stringify(saved), 999);

    expect(loaded.bestScore).toBe(815);
    expect(loaded.finishedRuns).toBe(0);
    expect(loaded.nextAdAtRun).toBe(2);
    expect(loaded.lastFullScreenAdAt).toBe(0);
  });

  it("keeps a saved pace", () => {
    const saved = {
      ...defaultProfile(100),
      finishedRuns: 7,
      nextAdAtRun: 8,
      lastFullScreenAdAt: 1234,
    };

    const loaded = parseProfile(JSON.stringify(saved), 999);

    expect([loaded.finishedRuns, loaded.nextAdAtRun, loaded.lastFullScreenAdAt]).toEqual([
      7, 8, 1234,
    ]);
  });

  it("discards an unknown future schema version", () => {
    const future = JSON.stringify({ ...defaultProfile(0), schemaVersion: 99, bolts: 5 });
    const parsed = parseProfile(future, 7);
    expect(parsed.bolts).toBe(0); // fell back to a fresh default
    expect(parsed.unlockedThemeIds).toEqual(["neon-reactor"]);
  });
});

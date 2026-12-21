import type { GameEvent } from "../../src/domain/events";
import type { GridCell } from "../../src/domain/gameTypes";
import {
  buildEffectPlan,
  MAX_BOARD_PARTICLES,
  spreadPick,
} from "../../src/ui/effects/eventEffects";

function clearPlan(rows: number[], columns: number[] = [], reducedMotion = false) {
  const events: GameEvent[] = [
    { type: "linesCleared", rows, columns },
    { type: "scoreChanged", delta: (rows.length + columns.length) * 100, score: 1_000 },
  ];
  return buildEffectPlan(events, reducedMotion);
}

function cellKey(cell: { row: number; column: number }): string {
  return `${cell.row},${cell.column}`;
}

describe("line-clear presentation contract", () => {
  it("maps one line to the Tier-1 450ms treatment with a light push", () => {
    const plan = clearPlan([2]);
    expect(plan.clear).toMatchObject({ lineCount: 1, tier: 1, rows: [2], columns: [] });
    expect(plan.clear?.timing.recoveryEndMs).toBe(450);
    expect(plan.boardImpulse).toEqual({ source: "clear", amplitudePx: 1.5, durationMs: 120 });
  });

  it("escalates double and triple clears monotonically", () => {
    const single = clearPlan([0]).clear!;
    const double = clearPlan([0, 1]).clear!;
    const triple = clearPlan([0, 1, 2]).clear!;
    expect(double.tier).toBe(2);
    expect(triple.tier).toBe(3);
    expect(double.bloomIntensity).toBeGreaterThan(single.bloomIntensity);
    expect(triple.bloomIntensity).toBeGreaterThan(double.bloomIntensity);
    expect(double.timing.recoveryEndMs).toBeGreaterThan(single.timing.recoveryEndMs);
    expect(triple.timing.recoveryEndMs).toBeGreaterThan(double.timing.recoveryEndMs);
    expect([
      single.timing.recoveryEndMs,
      double.timing.recoveryEndMs,
      triple.timing.recoveryEndMs,
      clearPlan([0, 1, 2, 3]).clear?.timing.recoveryEndMs,
    ]).toEqual([450, 560, 680, 880]);
  });

  it("caps four or more lines at the maximum normal-clear tier", () => {
    expect(clearPlan([0, 1, 2, 3]).clear?.tier).toBe(4);
    expect(clearPlan([0, 1, 2, 3, 4], [0]).clear?.tier).toBe(4);
    expect(clearPlan([0, 1, 2, 3]).clear?.timing.recoveryEndMs).toBe(880);
  });

  it("pushes the board harder for more lines and keeps explosions stronger", () => {
    expect(
      [[0], [0, 1], [0, 1, 2], [0, 1, 2, 3]].map((rows) => {
        const impulse = clearPlan(rows).boardImpulse;
        return [impulse?.amplitudePx, impulse?.durationMs];
      }),
    ).toEqual([
      [1.5, 120],
      [3, 170],
      [5, 250],
      [7, 350],
    ]);

    const explosion = buildEffectPlan(
      [
        {
          type: "explosionStarted",
          explosionId: "x",
          pieceId: "p",
          sourceCells: [{ row: 0, column: 0 }],
        },
      ],
      false,
    );
    expect(explosion.boardImpulse?.amplitudePx).toBeGreaterThan(7);
  });

  it("disables impulse under Reduced Motion while preserving clear geometry", () => {
    const plan = clearPlan([1, 4], [3], true);
    expect(plan.boardImpulse).toBeNull();
    expect(plan.clear).toMatchObject({ rows: [1, 4], columns: [3], lineCount: 3 });
    expect(plan.clear?.cells.length).toBeGreaterThan(0);
  });

  it("keeps row and column lanes in one coordinated contract", () => {
    const plan = clearPlan([3], [5]);
    expect(plan.clear).not.toBeNull();
    expect(plan.clear?.rows).toEqual([3]);
    expect(plan.clear?.columns).toEqual([5]);
    expect(plan.clear?.lineCount).toBe(2);
  });

  it("deduplicates participating cells and records each intersection once", () => {
    const clear = clearPlan([1, 5], [2, 6]).clear!;
    expect(clear.cells).toHaveLength(28);
    expect(new Set(clear.cells.map(cellKey)).size).toBe(clear.cells.length);
    expect(clear.intersections).toEqual([
      { row: 1, column: 2 },
      { row: 1, column: 6 },
      { row: 5, column: 2 },
      { row: 5, column: 6 },
    ]);
  });

  it("does not mutate committed events or consume random state", () => {
    const events: GameEvent[] = [
      { type: "linesCleared", rows: [4], columns: [7] },
      { type: "scoreChanged", delta: 240, score: 800 },
    ];
    const before = JSON.stringify(events);
    const random = jest.spyOn(Math, "random");
    buildEffectPlan(events, false);
    expect(JSON.stringify(events)).toBe(before);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });
});

describe("clear shards", () => {
  const block = (colorId: string): GridCell => ({ kind: "normal", colorId });
  /** Row 2 is purple with rubble at column 3 and a gap at column 7. */
  const grid: GridCell[][] = Array.from({ length: 8 }, (_, row) =>
    Array.from({ length: 8 }, (_unused, column): GridCell => {
      if (row !== 2 || column === 7) return { kind: "empty" };
      return column === 3 ? { kind: "rubble", explosionId: "e" } : block("purple");
    }),
  );
  const events: GameEvent[] = [
    { type: "piecePlaced", handId: "h", pieceId: "p", cells: [{ row: 2, column: 7 }] },
    { type: "linesCleared", rows: [2], columns: [] },
  ];
  const shards = () =>
    buildEffectPlan(events, false, { previousGrid: grid, placedColorId: "amber" }).clear!.shards;

  it("throws more, bigger and farther shards for more lines", () => {
    const table = [[0], [0, 1], [0, 1, 2], [0, 1, 2, 3]].map((rows) => {
      const all = clearPlan(rows).clear!.shards;
      return [all.length, all[0].sizeRatio, Math.max(...all.map((shard) => shard.distanceCells))];
    });
    expect(table.map(([count, size]) => [count, size])).toEqual([
      [24, 0.22],
      [32, 0.26],
      [40, 0.3],
      [40, 0.34],
    ]);
    [0.9, 1.2, 1.5, 1.8].forEach((travel, index) => {
      expect(table[index][2]).toBeLessThanOrEqual(travel);
      expect(table[index][2]).toBeGreaterThan(travel * 0.85);
    });
  });

  it("gives each shard the colour of the block it came from", () => {
    const colorAt = (column: number) => [
      ...new Set(
        shards()
          .filter((shard) => shard.cell.column === column)
          .map((shard) => shard.colorId),
      ),
    ];
    expect(colorAt(0)).toEqual(["purple"]);
    expect(colorAt(3)).toEqual([null]);
    expect(colorAt(7)).toEqual(["amber"]);
  });

  it("covers the whole line and starts along its direction", () => {
    const all = shards();
    expect(new Set(all.map((shard) => shard.cell.column)).size).toBe(8);
    const delays = all.map((shard) => shard.delayMs);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(delays[0]).toBe(0);
    expect(delays[delays.length - 1]).toBeGreaterThan(0);
  });

  it("repeats exactly for the same turn and has unique keys", () => {
    expect(shards()).toEqual(shards());
    expect(new Set(shards().map((shard) => shard.key)).size).toBe(24);
  });

  it("has none under Reduced Motion and never passes the particle budget", () => {
    expect(clearPlan([2], [], true).clear?.shards).toEqual([]);
    const everything = clearPlan([0, 1, 2, 3, 4, 5, 6, 7], [0, 1]).clear!.shards;
    expect(everything.length).toBeLessThanOrEqual(MAX_BOARD_PARTICLES);
    expect(new Set(everything.map((shard) => shard.cell.row)).size).toBe(8);
  });

  it("spreads a smaller budget over the whole list", () => {
    expect(spreadPick([0, 1, 2, 3, 4, 5, 6, 7], 4)).toEqual([0, 2, 4, 6]);
    expect(spreadPick([0, 1], 4)).toEqual([0, 0, 1, 1]);
    expect(spreadPick([], 4)).toEqual([]);
    expect(spreadPick([1, 2], 0)).toEqual([]);
  });
});

import type { CellPosition } from "../../../domain/placement";
import { BOARD, CELL, cellX, cellY, sampled, type SceneKit } from "./kit";
import { CANDY_PIECES } from "./sprites";
import { BLOCK_LIGHT, CANDY_TIERS, SAVE_HOLD_MS } from "./tiers";
import type { Track } from "./types";

export type BrokenCell = CellPosition & { block: string };

type Burst = {
  cells: readonly BrokenCell[];
  rows: readonly number[];
  columns: readonly number[];
  pivot: readonly CellPosition[];
  combo: number;
  /** Null for a clear that scores nothing (the continue's blast): no points
   *  label and nothing flies to the score. */
  points: number | null;
  pre: number;
  dimmed: boolean;
  /** Blocks still on the board, which hop away from the burst. */
  settled: readonly CellPosition[];
};

const STREAK_FADE: Track = [
  [0, 0],
  [0.15, 1],
  [1, 0],
];
const STREAK_LONG: Track = [
  [0, 40 / 170],
  [0.3, 1],
  [1, 90 / 170],
];
const STEADY: Track = [[0, 1]];
const DIM_LIFE = 620;
const DIM_FADE: Track = [
  [0, 0],
  [110 / DIM_LIFE, 0.58],
  [SAVE_HOLD_MS / DIM_LIFE, 0.58],
  [1, 0],
];

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Blocks swell, crack and break into candy, outward from the placed piece.
 *  Returns when the points reach the score. */
export function burst(
  kit: SceneKit,
  { cells, rows, columns, pivot, combo, points, pre, dimmed, settled }: Burst,
): { first: number; last: number } {
  const count = Math.min(rows.length + columns.length, 4);
  const tier = CANDY_TIERS[count - 1];
  const power = 1 + Math.min(combo - 1, 5) * 0.09;
  if (dimmed) {
    kit.keep({
      sprite: "dot",
      tint: "#070b2e",
      layer: 1,
      start: 0,
      life: DIM_LIFE,
      x: BOARD / 2,
      y: BOARD / 2,
      w: BOARD,
      alpha: DIM_FADE,
    });
  }

  const order = cells.map((cell) => {
    const far = Math.min(
      ...pivot.map((from) => Math.abs(from.row - cell.row) + Math.abs(from.column - cell.column)),
    );
    return { ...cell, at: Math.round(pre + tier.gap * far ** 0.88 + tier.swell) };
  });

  // Every block first and every splinter after, so none hides behind a
  // neighbour that has not broken yet.
  for (const { row, column, block, at } of order) {
    const begin = (at - tier.swell) / at;
    const part = tier.swell / at;
    const held = pre > 0 ? 1.05 : 1;
    const body = { x: cellX(column), y: cellY(row), layer: 1 as const, start: 0, life: at };
    const size: Track = [
      [0, 1],
      [begin, held],
      [begin + part * 0.55, tier.big * 1.02],
      [1, tier.big],
    ];
    const shake = dimmed || count > 2 ? 1.3 : 0;
    kit.keep({ sprite: block, ...body, w: CELL, size, shake });
    kit.keep({
      sprite: "flash",
      ...body,
      w: CELL,
      size,
      shake,
      alpha: [
        [0, 0],
        [begin, pre > 0 ? 0.12 : 0],
        [begin + part * 0.35, 0.4],
        [1, 0.06],
      ],
    });
    kit.keep({
      sprite: "crack",
      ...body,
      w: CELL,
      size,
      shake,
      alpha: [
        [0, 0],
        [begin + part * 0.3, 0],
        [begin + part * 0.55, 1],
      ],
    });
  }

  for (const { row, column, block, at } of order) {
    const x = cellX(column);
    const y = cellY(row);
    const light = BLOCK_LIGHT[block];
    const wide = CELL * (2.5 + count * 0.35);
    kit.glow({ x, y }, light, CELL * 1.3, wide, at - 24, 250 + count * 25, 1);
    for (let index = 0; index < tier.shards; index++) {
      const piece = CANDY_PIECES[index];
      const length = Math.hypot(piece.x, piece.y) || 0.3;
      const force = tier.speed * power * kit.rnd(0.7, 1.35);
      const vx = (piece.x / length) * force + kit.rnd(-50, 50);
      const vy = (piece.y / length) * force * 0.8 - tier.speed * kit.rnd(0.5, 1.1);
      const near = count > 2 && kit.rnd() < 0.09;
      kit.chunk(
        block,
        index,
        { x: x + piece.x * CELL * tier.big, y: y + piece.y * CELL * tier.big },
        vx,
        vy,
        at,
        tier.life * kit.rnd(0.8, 1),
        { scale: tier.shardSize * power ** 0.5, near, layer: near ? 2 : 1 },
      );
    }
    for (let index = 0; index < tier.crumbs; index++) {
      const vx = kit.rnd(-1, 1) * tier.speed * 1.7;
      const vy = kit.rnd(-1.7, 0.4) * tier.speed;
      kit.chunk(block, 4, { x, y }, vx, vy, at, tier.life * 0.8, { scale: kit.rnd(0.32, 0.6) });
    }
    const spark = { x: x + kit.rnd(-16, 16), y: y + kit.rnd(-16, 16) };
    kit.sparkle(spark, kit.rnd(24, 34) + count * 4, at + kit.rnd(0, 130));
  }

  const middle = {
    x: mean(pivot.map((cell) => cellX(cell.column))),
    y: mean(pivot.map((cell) => cellY(cell.row))),
  };
  const streak = {
    sprite: "streak",
    tint: count > 1 || combo > 1 ? "#ffe9a8" : "#ffffff",
    layer: 1 as const,
    start: pre,
    life: 250 + count * 25,
    w: 170,
    h: 16 + count * 5,
    size: STREAK_LONG,
    tall: STEADY,
    alpha: STREAK_FADE,
  };
  for (const way of [-1, 1]) {
    rows.forEach((row) =>
      kit.keep({ ...streak, x: middle.x + way * 30, y: cellY(row), dx: way * 250 }),
    );
    columns.forEach((column) =>
      kit.keep({
        ...streak,
        x: cellX(column),
        y: middle.y + way * 30,
        dy: way * 250,
        turn: Math.PI / 2,
      }),
    );
  }

  const first = pre + tier.swell;
  if (count > 1) {
    kit.ring(middle, "#ffe7a0", 50, 250 + count * 50, first - 30, 380 + count * 40);
  }
  if (count > 2) {
    kit.glow(middle, "#ffd35a", 200, 620, first - 40, 420, 0.6);
    kit.ring(middle, "#ffffff", 30, 320, first + 90, 480, 0.7);
  }
  kit.kicks.push({
    start: first - 20,
    life: 240 + count * 70,
    amount: tier.push * power,
    zoom: tier.zoom,
    down: false,
  });
  kit.hop(settled, cells, (3.2 + count * 1.6) * power, first);
  if (points === null) {
    return { first, last: first };
  }
  kit.labels.push({
    text: `+${points}`,
    x: clamp(middle.x, 50, 270),
    y: middle.y + (middle.y > 218 ? -24 : 26),
    size: 24 + count * 5,
    color: "#fff3d6",
    start: first + 60,
  });
  return kit.pointsToScore(
    [...order].sort((a, b) => a.at - b.at),
    Math.min(tier.stars + (combo - 1) * 2, 20),
    50,
  );
}

const DUST_FADE = sampled((time) => 0.5 * (1 - time), [0, 1]);
const DUST_WIDE: Track = [
  [0, 14 / 30],
  [1, 1],
];
const DUST_TALL: Track = [
  [0, 10 / 18],
  [1, 1],
];
const TAP: Track = [
  [0, 1.12],
  [0.3, 0.98],
  [1, 1],
];
const TAP_FADE: Track = [
  [0, 0],
  [0.18, 0.62],
  [1, 0],
];

/** A piece lands: a press on the board, chips from its edges and dust below. */
export function landing(
  kit: SceneKit,
  pivot: readonly CellPosition[],
  block: string,
  settled: readonly CellPosition[],
) {
  const has = (row: number, column: number) =>
    pivot.some((cell) => cell.row === row && cell.column === column);
  const edges = pivot.flatMap(({ row, column }) =>
    [
      { row: row + 1, column, dx: 0, dy: 0.5 },
      { row, column: column - 1, dx: -0.5, dy: 0.3 },
      { row, column: column + 1, dx: 0.5, dy: 0.3 },
    ]
      .filter((side) => !has(side.row, side.column))
      .map(({ dx, dy }) => ({ x: cellX(column) + dx * CELL, y: cellY(row) + dy * CELL, dx })),
  );
  edges
    .filter((edge) => edge.dx === 0)
    .forEach(({ x, y }) =>
      [-1, 1].forEach((way) =>
        kit.extra({
          sprite: "puff",
          tint: "#b797a8",
          layer: 0,
          start: 50,
          life: 340,
          x: x + way * 8,
          y: y - 2,
          w: 30,
          h: 18,
          dx: way * 20,
          dy: -5,
          size: DUST_WIDE,
          tall: DUST_TALL,
          alpha: DUST_FADE,
        }),
      ),
    );
  pivot.forEach(({ row, column }, index) => {
    const at = { x: cellX(column), y: cellY(row) };
    kit.glow(at, BLOCK_LIGHT[block], CELL * 1.2, CELL * 2.6, 40, 300, 0.85, 0);
    kit.keep({
      sprite: "flash",
      layer: 1,
      start: index * 14,
      life: 230,
      ...at,
      w: CELL,
      size: TAP,
      alpha: TAP_FADE,
    });
  });
  edges.slice(0, 10).forEach(({ x, y, dx }) => {
    const vx = dx * 420 + kit.rnd(-90, 90);
    const scale = kit.rnd(0.45, 0.8);
    kit.chunk(block, 4, { x, y }, vx, -kit.rnd(110, 250), 50, 420, { scale, gravity: 820 });
  });
  kit.kicks.push({ start: 40, life: 190, amount: 5, zoom: 0, down: true });
  kit.hop(
    settled.filter((cell) => !has(cell.row, cell.column)),
    pivot,
    6.5,
    50,
  );
}

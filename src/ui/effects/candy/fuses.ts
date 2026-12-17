import { EXPLOSION_SCORE_PENALTY } from "../../../config/balance";
import type { CellPosition } from "../../../domain/placement";
import type { BrokenCell } from "./clears";
import { CELL, cellX, cellY, sampled, type SceneKit } from "./kit";
import { CANDY_PIECES } from "./sprites";
import { BOOM_MS } from "./tiers";
import type { Track } from "./types";

export type StoppedFuse = {
  left: number;
  /** The cell that showed the number. */
  badge: CellPosition;
  /** Cells of the piece that are still on the board. */
  rest: readonly CellPosition[];
};

const REST_SIZE: Track = [
  [0, 1],
  [0.25, 1.16],
  [1, 1],
];
const REST_FADE: Track = [
  [0, 0],
  [0.15, 0.9],
  [1, 0],
];

/** A fuse stopped by a clear. At 1 the number swells while the board waits. */
export function stopFuse(kit: SceneKit, fuse: StoppedFuse, start: number) {
  const at = { x: cellX(fuse.badge.column), y: cellY(fuse.badge.row) };
  const close = fuse.left === 1;
  kit.badges.push({
    text: String(fuse.left),
    ...at,
    start: 0,
    life: start,
    hot: close,
    grow: close ? 2.15 : 1.5,
    late: false,
    shake: close ? 2.4 : 0,
  });
  const color = close ? "#ffd35a" : "#ffe7b5";
  kit.ring(at, color, 24, close ? 330 : 130, start, close ? 560 : 340);
  kit.glow(at, color, 60, close ? 420 : 150, start - 10, close ? 480 : 300, close ? 0.95 : 0.7);
  if (close) {
    kit.ring(at, "#ffffff", 20, 230, start + 80, 480, 0.8);
  }
  const sparks = close ? 12 : 5;
  for (let index = 0; index < sparks; index++) {
    const angle = (index / sparks) * Math.PI * 2 + kit.rnd(0, 0.4);
    const far = kit.rnd(close ? 50 : 22, close ? 130 : 46);
    const spot = { x: at.x + Math.cos(angle) * far, y: at.y + Math.sin(angle) * far };
    const size = kit.rnd(24, close ? 52 : 30);
    kit.sparkle(spot, size, start + kit.rnd(20, close ? 260 : 110), 430, "#fff0bd", 2);
  }
  for (const cell of fuse.rest) {
    kit.keep({
      sprite: "flash",
      tint: "#ffd35a",
      layer: 1,
      start: start - 20,
      life: 420,
      x: cellX(cell.column),
      y: cellY(cell.row),
      w: CELL,
      size: REST_SIZE,
      alpha: REST_FADE,
    });
  }
}

type Blast = { cells: readonly BrokenCell[]; badge: CellPosition };

type Explosion = {
  blasts: readonly Blast[];
  rubble: readonly CellPosition[];
  settled: readonly CellPosition[];
  /** A clear in the same turn plays first. */
  wait: number;
};

const PUFF_COLORS = ["#8d7680", "#a8929a", "#6d5660"] as const;
const PUFF_SIZE = sampled((time) => (0.5 + 1.2 * (1 - (1 - time) ** 3)) / 1.7);
const PUFF_FADE: Track = [
  [0, 0],
  [0.1, 0.85],
  [0.4, 0.6],
  [1, 0],
];
const DUST_FADE: Track = [
  [0, 0.55],
  [1, 0],
];
const DUST_WIDE: Track = [
  [0, 0.8 / 1.7],
  [1, 1],
];
const DUST_TALL: Track = [
  [0, 0.5 / 0.8],
  [1, 1],
];
const SOLID: Track = [[0, 1]];

/** The fuse runs out. Heavy, dark and over quickly. Returns when it blows. */
export function explode(kit: SceneKit, { blasts, rubble, settled, wait }: Explosion): number {
  const boom = wait + BOOM_MS;

  // The real cells are rubble already. They stay hidden, with an empty cell
  // shown in their place, until each piece of rubble falls in.
  rubble.forEach((cell, index) => {
    const at = boom + 60 + index * 38;
    const x = cellX(cell.column);
    const y = cellY(cell.row);
    kit.nudges.push({ ...cell, start: at, kind: "drop" });
    kit.keep({ sprite: "well", layer: 0, start: 0, life: at, x, y, w: CELL, alpha: SOLID });
    kit.extra({
      sprite: "puff",
      tint: "#79606a",
      layer: 1,
      start: at,
      life: 420,
      x,
      y: y + CELL * 0.3,
      w: CELL * 1.7,
      h: CELL * 0.8,
      size: DUST_WIDE,
      tall: DUST_TALL,
      alpha: DUST_FADE,
    });
  });

  const middles = blasts.map(({ cells }) => ({
    x: cells.reduce((sum, cell) => sum + cellX(cell.column), 0) / cells.length,
    y: cells.reduce((sum, cell) => sum + cellY(cell.row), 0) / cells.length,
  }));
  const held = wait / boom;
  /** Nothing until the clear of this turn is over, then the last 430 ms. */
  const late = (value: (time: number) => number): Track => [
    [0, value(0)],
    ...sampled(value, [0, 0.2, 0.4, 0.55, 0.7, 0.85, 1]).map(
      ([time, size]) => [held + (1 - held) * time, size] as const,
    ),
  ];

  blasts.forEach(({ cells, badge }, number) => {
    const middle = middles[number];
    for (const cell of cells) {
      const body = {
        layer: 1 as const,
        start: 0,
        life: boom,
        x: cellX(cell.column),
        y: cellY(cell.row),
        w: CELL,
        shake: 3.4,
        size: late((time) => 1 + 0.16 * time ** 2),
      };
      kit.keep({ sprite: cell.block, ...body });
      const heat = late((time) => 0.8 * time ** 1.6);
      kit.keep({ sprite: "flash", tint: "#ff6a1f", ...body, alpha: heat });
      const crack = late((time) => Math.min(1, Math.max(0, (time - 0.55) * 3)));
      kit.keep({ sprite: "crack", ...body, alpha: crack });
    }
    for (const cell of cells) {
      const x = cellX(cell.column);
      const y = cellY(cell.row);
      CANDY_PIECES.forEach((piece, index) => {
        const vx = (x - middle.x) * 3 + piece.x * 620 + kit.rnd(-90, 90);
        const vy = (y - middle.y) * 3 + piece.y * 520 - kit.rnd(120, 360);
        const block = index % 3 === 2 ? "rubble" : cell.block;
        const scale = kit.rnd(0.8, 1.25);
        const near = kit.rnd() < 0.1;
        const life = kit.rnd(620, 900);
        kit.chunk(block, index, { x, y }, vx, vy, boom, life, { scale, near, layer: 2 });
      });
    }
    const at = { x: cellX(badge.column), y: cellY(badge.row) };
    if (wait > 0) {
      // The old number stays while the clear of this turn plays.
      const calm = { hot: true, grow: 1, late: false, shake: 0 };
      kit.badges.push({ text: "1", ...at, start: 0, life: wait, ...calm });
    }
    kit.badges.push({
      text: "0",
      ...at,
      start: wait,
      life: BOOM_MS,
      hot: true,
      grow: 1.55,
      late: true,
      shake: 3,
    });
    kit.glow(middle, "#ffb14a", 120, 520, boom - 10, 360, 1, 2);
    kit.glow(middle, "#fff3d0", 60, 250, boom - 10, 200, 1, 2);
    kit.ring(middle, "#ffd9a0", 40, 420, boom, 420);
    for (let index = 0; index < 13; index++) {
      const angle = (index / 13) * Math.PI * 2 + kit.rnd(0, 0.5);
      const far = kit.rnd(26, 92);
      kit.extra({
        sprite: "puff",
        tint: PUFF_COLORS[index % PUFF_COLORS.length],
        layer: 2,
        start: boom + kit.rnd(0, 60),
        life: kit.rnd(620, 900),
        ...middle,
        dx: Math.cos(angle) * far,
        dy: Math.sin(angle) * far - 34,
        w: kit.rnd(34, 58) * 1.7,
        turn: kit.rnd(0, 6),
        spin: 1,
        size: PUFF_SIZE,
        alpha: PUFF_FADE,
      });
    }
    for (let index = 0; index < 10; index++) {
      const vx = kit.rnd(-420, 420);
      const vy = kit.rnd(-520, 60);
      const scale = kit.rnd(0.3, 0.55);
      const life = kit.rnd(480, 760);
      kit.chunk("amber", 4, middle, vx, vy, boom, life, { scale, gravity: 760, layer: 2 });
    }
    kit.labels.push({
      text: `-${EXPLOSION_SCORE_PENALTY}`,
      x: 244,
      y: -14 + number * 22,
      size: 22,
      color: "#d3b5bd",
      start: boom + 120,
    });
  });

  kit.kicks.push({ start: boom, life: 560, amount: 15, zoom: 0.045, down: false });
  const hits = blasts.flatMap((blast) => blast.cells);
  kit.hop(settled, hits, 9, boom);
  const y = middles[0].y;
  kit.words.push({
    lines: [{ text: "BOOM!", size: 78, paint: "stone" }],
    y: y < 170 ? Math.min(262, y + 128) : y - 128,
    start: boom + 150,
    hold: 760,
  });
  return boom;
}

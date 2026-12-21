import type { CellPosition } from "../../../domain/placement";
import { presentationSeed, spreadPick } from "../eventEffects";
import { CANDY_PIECES } from "./sprites";
import type { Actor, Anchor, Badge, Kick, Label, Nudge, Track, Words } from "./types";

/** The board in page units. */
export const BOARD = 320;
const INSET = 4;
const GUTTER = 2;
export const CELL = (BOARD - 2 * INSET - 7 * GUTTER) / 8;
const PITCH = CELL + GUTTER;
export const cellX = (column: number) => INSET + column * PITCH + CELL / 2;
export const cellY = (row: number) => INSET + row * PITCH + CELL / 2;

export const easeOut = (time: number) => 1 - (1 - time) ** 3;
export const easeInOut = (time: number) =>
  time < 0.5 ? 4 * time ** 3 : 1 - (-2 * time + 2) ** 3 / 2;

const EVEN = [0, 0.06, 0.13, 0.21, 0.3, 0.42, 0.56, 0.72, 0.86, 1];

/** A curve the stage can follow in straight steps. */
export function sampled(value: (time: number) => number, times: readonly number[] = EVEN): Track {
  return times.map((time) => [time, Math.round(value(time) * 1000) / 1000] as const);
}

/** Grows from `from` to full size, fast first. */
const grows = (from: number) => sampled((time) => from + (1 - from) * easeOut(time));

const GLOW_FADE: Track = [
  [0, 0],
  [0.12, 1],
  [1, 0],
];
const RING_FADE: Track = [
  [0, 0],
  [0.1, 1],
  [0.45, 0.8],
  [1, 0],
];
const SPARK_SIZE = sampled((time) => Math.sin(Math.PI * easeOut(time)));
const SPARK_FADE: Track = [
  [0, 1],
  [0.6, 1],
  [1, 0],
];
const CHUNK_SHRINK = sampled((time) => 1 - 0.4 * time ** 3);
const CHUNK_NEAR: Track = [
  [0, 1],
  [1, 2.5],
];
const CHUNK_FADE: Track = [
  [0, 1],
  [0.68, 1],
  [1, 0],
];
const CHUNK_NEAR_FADE: Track = [
  [0, 1],
  [0.45, 1],
  [1, 0],
];
const STAR_SIZE: Track = [
  [0, 4 / 27],
  [0.22, 1],
  [0.7, 24 / 27],
  [1, 13 / 27],
];
/** Hangs, then rushes in. */
const STAR_PATH = sampled((time) => time ** 1.7);

const scaled = (track: Track, by: number): Track =>
  by === 1
    ? track
    : track.map(([time, value]) => [time, Math.round(value * by * 1000) / 1000] as const);

type Spot = { x: number; y: number; anchor?: Anchor };
type ChunkOptions = {
  scale?: number;
  gravity?: number;
  near?: boolean;
  layer?: Actor["layer"];
};

/** Collects one scene. Pictures that tell what happened are always kept; the
 *  rest is thinned evenly when a huge turn would be too much. */
export class SceneKit {
  readonly nudges: Nudge[] = [];
  readonly kicks: Kick[] = [];
  readonly words: Words[] = [];
  readonly labels: Label[] = [];
  readonly badges: Badge[] = [];
  private readonly drawn: { actor: Actor; extra: boolean }[] = [];
  private seed: number;

  constructor(id: string) {
    this.seed = (presentationSeed(id) % 2147483646) + 1;
  }

  /** Presentation-only variation, the same for the same turn. Never touches the
   *  game's own random numbers. */
  rnd(from = 0, to = 1): number {
    this.seed = (this.seed * 48271) % 2147483647;
    return from + (this.seed / 2147483647) * (to - from);
  }

  keep(actor: Actor) {
    this.drawn.push({ actor, extra: false });
  }

  extra(actor: Actor) {
    this.drawn.push({ actor, extra: true });
  }

  actors(limit: number): Actor[] {
    const extras = this.drawn.filter((one) => one.extra);
    const room = Math.max(0, limit - (this.drawn.length - extras.length));
    if (extras.length <= room) {
      return this.drawn.map((one) => one.actor);
    }
    const chosen = new Set(spreadPick(extras, room));
    return this.drawn.filter((one) => !one.extra || chosen.has(one)).map((one) => one.actor);
  }

  glow(
    at: Spot,
    tint: string,
    from: number,
    to: number,
    start: number,
    life: number,
    alpha = 0.8,
    layer: Actor["layer"] = 1,
  ) {
    this.extra({
      sprite: "glow",
      tint,
      layer,
      start,
      life,
      ...at,
      w: to,
      size: grows(from / to),
      alpha: scaled(GLOW_FADE, alpha),
    });
  }

  ring(
    at: Spot,
    tint: string,
    from: number,
    to: number,
    start: number,
    life: number,
    alpha = 0.95,
    layer: Actor["layer"] = 1,
  ) {
    this.extra({
      sprite: "ring",
      tint,
      layer,
      start,
      life,
      ...at,
      w: to,
      size: grows(from / to),
      alpha: scaled(RING_FADE, alpha),
    });
  }

  sparkle(
    at: Spot,
    size: number,
    start: number,
    life = 380,
    tint = "#fff6dc",
    layer: Actor["layer"] = 1,
  ) {
    this.extra({
      sprite: "spark",
      tint,
      layer,
      start,
      life,
      ...at,
      w: size,
      turn: this.rnd(-0.4, 0.4),
      spin: 0.9,
      size: SPARK_SIZE,
      alpha: SPARK_FADE,
    });
  }

  chunk(
    block: string,
    piece: number,
    at: Spot,
    vx: number,
    vy: number,
    start: number,
    life: number,
    { scale = 1, gravity = 900, near = false, layer = 1 }: ChunkOptions = {},
  ) {
    this.extra({
      sprite: `${block}-${piece}`,
      layer,
      start,
      life,
      ...at,
      w: CANDY_PIECES[piece].w * CELL * scale,
      h: CANDY_PIECES[piece].h * CELL * scale,
      vx,
      vy,
      gravity,
      spin: this.rnd(-7, 7),
      size: near ? CHUNK_NEAR : CHUNK_SHRINK,
      alpha: near ? CHUNK_NEAR_FADE : CHUNK_FADE,
    });
  }

  /** Points leave the broken blocks and fly into the score. Returns when the
   *  first and the last arrive. */
  pointsToScore(
    from: readonly { row: number; column: number; at: number }[],
    count: number,
    start: number,
  ): { first: number; last: number } {
    let first = Infinity;
    let last = 0;
    for (let index = 0; index < count; index++) {
      const source = from[Math.floor((index * from.length) / count)];
      const go = start + source.at + index * 26;
      const life = 400 + Math.round(this.rnd(0, 70));
      this.keep({
        sprite: "star",
        layer: 3,
        start: go,
        life,
        x: cellX(source.column),
        y: cellY(source.row),
        w: 27,
        spin: 5,
        size: STAR_SIZE,
        toAnchor: "score",
        path: STAR_PATH,
        bendX: this.rnd(-110, 110),
        bendY: 46,
      });
      const there = { anchor: "score" as const, x: this.rnd(-34, 34), y: this.rnd(-10, 12) };
      this.sparkle(there, 24, go + life, 260, "#fff2c4", 3);
      first = Math.min(first, go + life);
      last = Math.max(last, go + life);
    }
    return { first, last };
  }

  /** Blocks near a hit hop away from it, later and softer the further they are. */
  hop(
    standing: readonly CellPosition[],
    hits: readonly CellPosition[],
    strength: number,
    start: number,
  ) {
    for (const { row, column } of standing) {
      let near = Infinity;
      let dx = 0;
      let dy = 0;
      for (const hit of hits) {
        const far = Math.hypot(row - hit.row, column - hit.column);
        if (far < near) {
          near = far;
          dx = (column - hit.column) / (far || 1);
          dy = (row - hit.row) / (far || 1);
        }
      }
      const power = strength * Math.exp(-(near - 1) * 0.55);
      if (near > 0 && power > 0.35) {
        const delay = Math.round((near - 1) * 34);
        this.nudges.push({ row, column, start: start + delay, kind: "hop", dx, dy, power });
      }
    }
  }
}

import type { Stars } from "../../runGoal";
import { BOARD, easeInOut, easeOut, type SceneKit } from "./kit";
import { STAR_FLIGHT_MS } from "./tiers";
import type { Anchor, CandyScene, Track } from "./types";

const GOLD = "#ffd35a";
const SPARK = "#fff0bd";
const SHOW = { x: BOARD / 2, y: 120 };

/** Out of its slot in 380 ms, shown off, and back from 960 ms. */
const out = (ms: number) => easeOut(Math.min(1, ms / 380));
const back = (ms: number) => easeInOut(Math.min(1, Math.max(0, (ms - 960) / 390)));
const TIMES = [0, 40, 90, 150, 220, 300, 380, 660, 960, 1040, 1100, 1155, 1210, 1270, 1350];
const overFlight = (value: (ms: number) => number): Track =>
  TIMES.map((ms) => [ms / STAR_FLIGHT_MS, Math.round(value(ms) * 1000) / 1000] as const);
const PATH = overFlight((ms) => 1 - out(ms) + back(ms));
const TURNING = overFlight(
  (ms) => (1 - out(ms)) * -6 + back(ms) * 6.2 + Math.sin(ms / 160) * 0.05 * (1 - back(ms)),
);
const SIZE: Track = [
  [0, 16 / 178],
  [300 / 1350, 1],
  [390 / 1350, 138 / 178],
  [480 / 1350, 152 / 178],
  [960 / 1350, 152 / 178],
  [1, 17 / 178],
];

/** A star is earned: it leaves the goal row, shows off, and lands in its slot. */
export function earnStar(
  kit: SceneKit,
  stars: Exclude<Stars, 0>,
  start: number,
): CandyScene["starVeil"] {
  const slot = `star${stars - 1}` as Anchor;
  const flight = {
    layer: 3 as const,
    start,
    life: STAR_FLIGHT_MS,
    ...SHOW,
    toAnchor: slot,
    path: PATH,
    size: SIZE,
  };
  kit.keep({ sprite: "glow", tint: GOLD, ...flight, w: 178 * 2.5, alpha: [[0, 0.75]] });
  kit.keep({ sprite: "star", ...flight, w: 178, turning: TURNING });
  celebrate(kit, start + 290);
  kit.kicks.push({ start: start + 300, life: 260, amount: 4, zoom: 0.03, down: false });
  kit.words.push({
    lines: [{ text: stars === 1 ? "1 STAR!" : `${stars} STARS!`, size: 60, paint: "gold" }],
    y: 232,
    start: start + 270,
    hold: 780,
  });

  const landed = start + STAR_FLIGHT_MS;
  const at = { anchor: slot, x: 0, y: 0 };
  kit.ring(at, GOLD, 10, 90, landed, 360, 0.95, 3);
  for (let index = 0; index < 5; index++) {
    const spot = { anchor: slot, x: kit.rnd(-18, 18), y: kit.rnd(-12, 12) };
    kit.sparkle(spot, kit.rnd(16, 26), landed + kit.rnd(0, 120), 320, SPARK, 3);
  }
  return { index: stars - 1, until: landed };
}

/** The best score is passed in the middle of a run. */
export function celebrateBest(kit: SceneKit, start: number) {
  celebrate(kit, start);
  kit.kicks.push({ start, life: 260, amount: 4, zoom: 0.03, down: false });
  kit.words.push({
    lines: [{ text: "NEW BEST!", size: 60, paint: "gold" }],
    y: SHOW.y,
    start,
    hold: 1000,
  });
}

function celebrate(kit: SceneKit, start: number) {
  kit.ring(SHOW, GOLD, 60, 380, start + 10, 520);
  for (let index = 0; index < 12; index++) {
    const angle = (index / 12) * Math.PI * 2;
    const far = kit.rnd(88, 138);
    const spot = { x: SHOW.x + Math.cos(angle) * far, y: SHOW.y + Math.sin(angle) * far * 0.8 };
    kit.sparkle(spot, kit.rnd(24, 46), start + kit.rnd(0, 420), 460, SPARK, 3);
  }
}

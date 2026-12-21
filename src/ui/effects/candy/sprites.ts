/** Pictures bundled with the candy stage, made by `art/effects/build_effects.py`.
 *  A picture is sent to the stage by its place in this list. */
const BLOCKS = ["cyan", "purple", "amber", "green", "pink", "rubble"] as const;

/** Where each broken piece sits inside its block, and its size, as shares of the
 *  block. Printed by the art tool. */
export const CANDY_PIECES = [
  { x: -0.248, y: -0.236, w: 0.5, h: 0.524 },
  { x: 0.241, y: 0.233, w: 0.512, h: 0.565 },
  { x: 0.245, y: -0.261, w: 0.506, h: 0.47 },
  { x: -0.258, y: 0.255, w: 0.476, h: 0.524 },
  { x: -0.013, y: 0.016, w: 0.339, h: 0.345 },
  { x: 0.047, y: 0.373, w: 0.476, h: 0.286 },
] as const;

export const CANDY_SPRITES: readonly string[] = [
  ...BLOCKS,
  ...BLOCKS.flatMap((block) => CANDY_PIECES.map((_, index) => `${block}-${index}`)),
  "flash",
  "crack",
  "glow",
  "ring",
  "spark",
  "puff",
  "streak",
  "star",
  "dot",
  "well",
];

const INDEX = new Map(CANDY_SPRITES.map((name, index) => [name, index]));

export function spriteIndex(name: string): number {
  const index = INDEX.get(name);
  if (index === undefined) {
    throw new Error(`The candy stage has no picture "${name}"`);
  }
  return index;
}

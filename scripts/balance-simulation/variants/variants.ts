/**
 * Rule variants compared by BD3-007. Simulation only.
 *
 * Source of the proposed values:
 * `docs/proposals/commercial-blueprint-2026-11/02-game-design.md` §2–§4.
 */
import { TIMED_COUNTDOWN_TIERS } from "../../../src/config/balance";
import { TODAY_CONFIG, type CountdownTier, type LiveRampTier, type VariantConfig } from "./engine";

function shiftedTiers(add: number, factor = 1): CountdownTier[] {
  return TIMED_COUNTDOWN_TIERS.map((tier) => ({
    minTurn: tier.minTurn,
    countdown: tier.countdown * factor + add,
  }));
}

/** §2.1: no live pieces for turns 1–5, one per hand to turn 30, a 35% chance
 *  of a second to turn 80, two per hand afterwards. Hands start on turns
 *  1, 4, 7 …, so the first live piece arrives in the hand that starts turn 7. */
export const PROPOSED_LIVE_RAMP: readonly LiveRampTier[] = [
  { minTurn: 81, live: 2, extraChance: 0 },
  { minTurn: 31, live: 1, extraChance: 0.35 },
  { minTurn: 6, live: 1, extraChance: 0 },
  { minTurn: 1, live: 0, extraChance: 0 },
];

type Base = Pick<
  VariantConfig,
  | "id"
  | "label"
  | "fuseMode"
  | "countdownTiers"
  | "liveRamp"
  | "liveMinCells"
  | "defuseRule"
  | "defuseBlast"
>;

const BASES: readonly Base[] = [
  {
    id: "today",
    label: "Today (every piece timed, fuses 7/6/5/4)",
    fuseMode: "all",
    countdownTiers: TIMED_COUNTDOWN_TIERS,
    liveRamp: [],
    liveMinCells: 1,
    defuseRule: "whole",
    defuseBlast: false,
  },
  {
    id: "long3",
    label: "A. Longer fuses +3 (10/9/8/7)",
    fuseMode: "all",
    countdownTiers: shiftedTiers(3),
    liveRamp: [],
    liveMinCells: 1,
    defuseRule: "whole",
    defuseBlast: false,
  },
  {
    id: "long2x",
    label: "A. Longer fuses x2 (14/12/10/8)",
    fuseMode: "all",
    countdownTiers: shiftedTiers(0, 2),
    liveRamp: [],
    liveMinCells: 1,
    defuseRule: "whole",
    defuseBlast: false,
  },
  {
    id: "sel",
    label: "B. Selective fuses (proposed ramp, fuses 7/6/5/4)",
    fuseMode: "selective",
    countdownTiers: TIMED_COUNTDOWN_TIERS,
    liveRamp: PROPOSED_LIVE_RAMP,
    liveMinCells: 3,
    defuseRule: "whole",
    defuseBlast: false,
  },
  {
    id: "selBlast",
    label: "B + defuse blast",
    fuseMode: "selective",
    countdownTiers: TIMED_COUNTDOWN_TIERS,
    liveRamp: PROPOSED_LIVE_RAMP,
    liveMinCells: 3,
    defuseRule: "whole",
    defuseBlast: true,
  },
];

function withModifiers(base: Base, fairDeal: boolean, extended: boolean): VariantConfig {
  const suffix = `${fairDeal ? "+fair" : ""}${extended ? "+cat" : ""}`;
  const notes = [fairDeal ? "fair deal" : "", extended ? "extended catalog" : ""].filter(Boolean);
  return {
    ...base,
    id: `${base.id}${suffix}`,
    label: notes.length === 0 ? base.label : `${base.label} + ${notes.join(" + ")}`,
    fairDeal,
    comboWindow: 1,
    catalog: extended ? "extended" : "v1",
  };
}

/** Round 1: the grid BD3-007 asks for. The combo window is not a separate
 *  axis because it only changes score; every run records the best combo
 *  under both rules. */
export const ROUND_ONE: readonly VariantConfig[] = BASES.flatMap((base) => [
  withModifiers(base, false, false),
  withModifiers(base, true, false),
  withModifiers(base, false, true),
  withModifiers(base, true, true),
]);

function tuned(
  id: string,
  label: string,
  baseId: string,
  overrides: Partial<VariantConfig>,
): VariantConfig {
  const base = BASES.find((entry) => entry.id === baseId);
  if (!base) throw new Error(`Unknown base: ${baseId}`);
  return { ...withModifiers(base, true, false), ...overrides, id, label };
}

/** One live piece per hand from turn 6, never two. */
const ONE_LIVE_RAMP: readonly LiveRampTier[] = [
  { minTurn: 6, live: 1, extraChance: 0 },
  { minTurn: 1, live: 0, extraChance: 0 },
];

/** Round 2, added after round 1 showed that the share of fuses ending in an
 *  explosion barely moves while a whole piece must be cleared to defuse it.
 *  All use the fair deal and the V1 catalog. */
export const TUNING: readonly VariantConfig[] = [
  tuned("nofuse+fair", "C. No fuses at all (control)", "sel", {
    liveRamp: [{ minTurn: 1, live: 0, extraChance: 0 }],
  }),
  tuned("allAny+fair", "Every piece timed, clearing any cell defuses", "today", {
    defuseRule: "anyCell",
  }),
  tuned("allCore+fair", "Every piece timed, clearing the fuse cell defuses", "today", {
    defuseRule: "coreCell",
  }),
  tuned("selLong+fair", "B with fuses +3 (10/9/8/7)", "sel", {
    countdownTiers: shiftedTiers(3),
  }),
  tuned("selAny+fair", "B, clearing any cell defuses", "sel", { defuseRule: "anyCell" }),
  tuned("selCore+fair", "B, clearing the fuse cell defuses", "sel", { defuseRule: "coreCell" }),
  tuned("selCoreBlast+fair", "B, fuse cell + defuse blast", "sel", {
    defuseRule: "coreCell",
    defuseBlast: true,
  }),
  tuned("selCoreLong+fair", "B, fuse cell, fuses +3", "sel", {
    defuseRule: "coreCell",
    countdownTiers: shiftedTiers(3),
  }),
  tuned("selCoreOne+fair", "B, fuse cell, never more than one live piece per hand", "sel", {
    defuseRule: "coreCell",
    liveRamp: ONE_LIVE_RAMP,
  }),
  // Round 3: fuse-length schedules for the fuse-cell rule. Round 2 put the
  // first explosion too early at 7/6/5/4 and made skilled play too safe at +3.
  tuned("selCoreEarly+fair", "B, fuse cell, long opening fuses (10/6/5/4)", "sel", {
    defuseRule: "coreCell",
    countdownTiers: [
      { minTurn: 76, countdown: 4 },
      { minTurn: 41, countdown: 5 },
      { minTurn: 16, countdown: 6 },
      { minTurn: 1, countdown: 10 },
    ],
  }),
  tuned("selCorePlus1+fair", "B, fuse cell, fuses +1 (8/7/6/5)", "sel", {
    defuseRule: "coreCell",
    countdownTiers: shiftedTiers(1),
  }),
  tuned("selCorePlus2+fair", "B, fuse cell, fuses +2 (9/8/7/6)", "sel", {
    defuseRule: "coreCell",
    countdownTiers: shiftedTiers(2),
  }),
  tuned("selCoreSlope+fair", "B, fuse cell, long opening then +1 (10/7/6/5)", "sel", {
    defuseRule: "coreCell",
    countdownTiers: [
      { minTurn: 76, countdown: 5 },
      { minTurn: 41, countdown: 6 },
      { minTurn: 16, countdown: 7 },
      { minTurn: 1, countdown: 10 },
    ],
  }),
];

/** The rules the owner approved on 2026-12-17 and the app now plays: a fuse
 *  from the first hand, the fuse cell, the fair deal and a combo window of 3. */
export const LIVELY: VariantConfig = tuned("lively", "D. Lively start (production)", "sel", {
  defuseRule: "coreCell",
  comboWindow: 3,
  liveRamp: [
    { minTurn: 81, live: 2, extraChance: 0 },
    { minTurn: 31, live: 1, extraChance: 0.35 },
    { minTurn: 1, live: 1, extraChance: 0 },
  ],
});

export function allVariants(): VariantConfig[] {
  return [...ROUND_ONE, ...TUNING, LIVELY];
}

export function findVariant(id: string): VariantConfig {
  const variant = allVariants().find((entry) => entry.id === id);
  if (!variant) throw new Error(`Unknown variant: ${id}`);
  return variant;
}

if (ROUND_ONE[0].id !== TODAY_CONFIG.id) {
  throw new Error("The first variant must be today's rule set");
}

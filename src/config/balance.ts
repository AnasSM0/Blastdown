import type { ShapeCategory } from "../domain/shapes";

export const HAND_CATEGORY_WEIGHTS: Record<ShapeCategory, number> = {
  small: 0.4,
  medium: 0.4,
  large: 0.2,
};

export const HAND_SIZE = 3;

/** Draws allowed per slot to avoid repeating a shape already in the hand. */
export const HAND_UNIQUE_SHAPE_TRIES = 10;

/** Extra whole-hand draws allowed when nothing in a refill fits the board. */
export const HAND_FIT_REDRAWS = 20;

/** The first hands of a run use only the gentle categories. */
export const GENTLE_OPENING_HANDS = 2;

export const GENTLE_HAND_CATEGORIES: readonly ShapeCategory[] = ["small", "medium"];

/** In a player's very first run only, this many opening hands carry no fuse.
 *  Dealing is told only whether a run is the first; nothing else about the player. */
export const FIRST_RUN_FUSE_FREE_HANDS = 2;

/** Fuse pieces per hand by the turn the hand starts on. Scanned for the
 *  highest minTurn <= turn, so keep entries sorted descending. */
export const FUSE_RAMP: readonly {
  minTurn: number;
  fuses: number;
  /** Chance of one more fuse piece. */
  extraChance: number;
}[] = [
  { minTurn: 81, fuses: 2, extraChance: 0 },
  { minTurn: 31, fuses: 1, extraChance: 0.35 },
  { minTurn: 1, fuses: 1, extraChance: 0 },
];

/** Shapes with fewer cells never carry a fuse. */
export const FUSE_MIN_CELLS = 3;

/** Block colours. They never change play: a piece uses one random draw for its
 *  colour however many there are, so a seed always deals the same shapes. */
export const PIECE_COLOR_IDS = ["cyan", "purple", "amber", "green", "pink"] as const;
export type PieceColorId = (typeof PIECE_COLOR_IDS)[number];

export const PLACEMENT_SCORE_PER_CELL = 1;

/** Scores for one, two and three stars in a run. Display only: they change no
 *  rule and no score. Provisional, set from simulated players (2026-12-17). */
export const STAR_SCORES = [1_000, 3_000, 7_000] as const;

export const LINE_CLEAR_SCORE = 100;

export const MULTI_LINE_MULTIPLIERS: readonly {
  minLines: number;
  multiplier: number;
}[] = [
  { minLines: 4, multiplier: 3 },
  { minLines: 3, multiplier: 2 },
  { minLines: 2, multiplier: 1.5 },
  { minLines: 1, multiplier: 1 },
];

export const COMBO_MULTIPLIER_STEP = 0.25;

export const COMBO_MULTIPLIER_CAP = 3;

/** The combo ends on this many placements in a row without a clear. */
export const COMBO_WINDOW = 3;

/** Starting countdown by run turn (BUILD_SPEC.md §6.9). Scanned for the
 *  highest minTurn <= turn, so keep entries sorted descending. */
export const TIMED_COUNTDOWN_TIERS: readonly {
  minTurn: number;
  countdown: number;
}[] = [
  { minTurn: 76, countdown: 4 },
  { minTurn: 41, countdown: 5 },
  { minTurn: 16, countdown: 6 },
  { minTurn: 1, countdown: 7 },
];

export const DEFUSE_BONUS_BASE = 25;

export const DEFUSE_BONUS_PER_REMAINING_TURN = 10;

/** Remaining-turn values that emit a timerWarning event (BUILD_SPEC.md §6.11). */
export const TIMER_WARNING_VALUES: readonly number[] = [2, 1];

export const EXPLOSION_SCORE_PENALTY = 50;

/** Max empty orthogonal neighbours converted to rubble per expired piece. */
export const EXPLOSION_ADJACENT_RUBBLE_MAX_PER_PIECE = 4;

/** Max adjacent rubble added across all expirations in one turn. */
export const EXPLOSION_ADJACENT_RUBBLE_MAX_PER_TURN = 6;

/** Successful placements a freeze lasts for (BUILD_SPEC.md §6.16). One, so a
 *  use is spent and over in a single move (owner, 2026-12-20). */
export const FREEZE_PLACEMENTS = 1;

/** The most a freeze has ever held. A run saved before 2026-12-20 can still be
 *  holding this many moves, and it finishes them as it started. */
export const LONGEST_SAVED_FREEZE_PLACEMENTS = 2;

/** Freezes a run gives for free, before any by reward (owner, 2026-12-26). */
export const FREE_FREEZES_PER_RUN = 1;

/** Further freezes a run allows, each by rewarded ad. The total per run stays 3. */
export const MAX_REWARDED_FREEZES_PER_RUN = 2;

/** Defuses a run gives for free, before any by reward (owner, 2026-12-26). */
export const FREE_DEFUSES_PER_RUN = 1;

/** Further defuses a run allows, each by rewarded ad. The total per run stays 2. */
export const MAX_REWARDED_DEFUSES_PER_RUN = 1;

/** Undos a run gives for free, before any by reward (owner, 2026-12-20). */
export const FREE_UNDOS_PER_RUN = 1;

/** Further undos a run allows, each by rewarded ad. */
export const MAX_REWARDED_UNDOS_PER_RUN = 2;

/** Read only by the balance simulation's model of the revive before stage 4a. */
export const REVIVE_TIMER_BONUS = 2;

/** The highest count a saved fuse may show; the save guard rejects more. */
export const REVIVE_TIMER_CAP = 9;

/** Bolts currency reward formula (BUILD_SPEC.md §8.1):
 *  Bolts = floor(score / BOLTS_SCORE_DIVISOR) + successfully defused pieces. */
export const BOLTS_SCORE_DIVISOR = 250;

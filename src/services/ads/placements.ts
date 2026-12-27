import type { RewardedPlacement } from "./types";

/** Named, typed reward placements for the complete approved catalog. */
export const REWARD_PLACEMENTS = {
  freeze: "rewarded_freeze",
  defuse: "rewarded_defuse",
  /** The second and third Undo of a run; the first is free. */
  undo: "rewarded_undo",
  /** Restore a streak broken by one or two missed Daily days. */
  streakRestore: "rewarded_streak_restore",
  /** The one continue of a normal run (stage 4a). */
  continue: "rewarded_continue",
} as const satisfies Record<string, RewardedPlacement>;

export type RewardPlacementKey = keyof typeof REWARD_PLACEMENTS;

import type { RewardedPlacement } from "./types";

/** Named, typed reward placements for the complete V1 catalog. */
export const REWARD_PLACEMENTS = {
  freeze: "rewarded_freeze",
  defuse: "rewarded_defuse",
  /** The second and third Undo of a run; the first is free. */
  undo: "rewarded_undo",
} as const satisfies Record<string, RewardedPlacement>;

export type RewardPlacementKey = keyof typeof REWARD_PLACEMENTS;

import {
  FREE_DEFUSES_PER_RUN,
  FREE_FREEZES_PER_RUN,
  FREE_UNDOS_PER_RUN,
  MAX_REWARDED_DEFUSES_PER_RUN,
  MAX_REWARDED_FREEZES_PER_RUN,
  MAX_REWARDED_UNDOS_PER_RUN,
} from "../config/balance";
import { DAILY_FREE_KIT } from "../config/daily";
import type { GameState } from "./gameTypes";

type RunKind = Pick<GameState, "daily">;

/** Freezes a run allows in all: the Daily's free kit, or a normal run's free
 *  and rewarded uses. Saved runs count both in `rewardedFreezeUses`. */
export function freezeLimit(state: RunKind): number {
  return state.daily ? DAILY_FREE_KIT.freeze : FREE_FREEZES_PER_RUN + MAX_REWARDED_FREEZES_PER_RUN;
}

export function defuseLimit(state: RunKind): number {
  return state.daily ? DAILY_FREE_KIT.defuse : FREE_DEFUSES_PER_RUN + MAX_REWARDED_DEFUSES_PER_RUN;
}

/** Freezes a run gives without an advertisement. */
export function freeFreezeLimit(state: RunKind): number {
  return state.daily ? DAILY_FREE_KIT.freeze : FREE_FREEZES_PER_RUN;
}

/** Defuses a run gives without an advertisement. */
export function freeDefuseLimit(state: RunKind): number {
  return state.daily ? DAILY_FREE_KIT.defuse : FREE_DEFUSES_PER_RUN;
}

export function undoLimit(state: RunKind): number {
  return state.daily ? DAILY_FREE_KIT.undo : FREE_UNDOS_PER_RUN + MAX_REWARDED_UNDOS_PER_RUN;
}

/** Undos a run gives without an advertisement. */
export function freeUndoLimit(state: RunKind): number {
  return state.daily ? DAILY_FREE_KIT.undo : FREE_UNDOS_PER_RUN;
}

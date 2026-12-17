import { TIMED_COUNTDOWN_TIERS } from "../config/balance";

export function startingCountdownForTurn(turn: number): number {
  const tier = TIMED_COUNTDOWN_TIERS.find((entry) => turn >= entry.minTurn);
  return tier?.countdown ?? TIMED_COUNTDOWN_TIERS[TIMED_COUNTDOWN_TIERS.length - 1].countdown;
}

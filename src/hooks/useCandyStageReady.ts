import { useEffect, useState } from "react";

import { candyStageState } from "../../modules/candy-stage";

const ASK_EVERY_MS = 100;

/** True once the native stage can draw. Until then, and for good on a phone
 *  where its pictures could not be loaded, the game shows a turn its older way
 *  instead of showing nothing. */
export function useCandyStageReady(): boolean {
  const [state, setState] = useState(candyStageState);
  useEffect(() => {
    if (state !== "loading") {
      return undefined;
    }
    const timer = setInterval(() => setState(candyStageState()), ASK_EVERY_MS);
    return () => clearInterval(timer);
  }, [state]);
  return state === "ready";
}

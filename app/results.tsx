import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { BackHandler } from "react-native";

import { ResultsView } from "../src/components/ResultsScreen";
import { useEffectiveReducedMotion } from "../src/hooks/useEffectiveReducedMotion";
import { useLeaveFinishedRun } from "../src/hooks/useLeaveFinishedRun";
import { useAnalytics } from "../src/services/analytics";
import { recordPlaytestAction } from "../src/services/playtest/signal";
import { bestBeforeRun, bestScoreFor } from "../src/services/profile/settlement";
import { useProfile } from "../src/state/ProfileProvider";
import { useGameSession } from "../src/state/GameSessionProvider";

/** End-of-run results route. Settles the finished run exactly once, clears the
 *  resumable snapshot, and exposes only canonical Play Again and Home exits. */
export default function ResultsScreen() {
  const router = useRouter();
  const {
    controller,
    loaded: loadedRun,
    startNewRun,
    settleAndClearRun,
    bestAtSettlement,
  } = useGameSession();
  const { profile } = useProfile();
  const { track } = useAnalytics();
  const reducedMotion = useEffectiveReducedMotion();
  const state = controller.state;
  const routeTransitionRef = useRef(false);
  // Closed while a leave waited (a reminder tap goes Home): nothing more is
  // done from here (stage 4a-1 deferred minor, playtest finding F10).
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const stillHere = useCallback(() => mountedRef.current, []);
  // Decided once, when the screen opens: only an ended normal run has results
  // here. Opened any other way (a `blastdown://results` link over a live run,
  // or at a fresh launch) it goes Home and touches nothing (playtest finding
  // F11).
  const [matchingRun] = useState(
    () => loadedRun === "normal" && !state.daily && state.status === "gameOver",
  );
  // Both exits leave a finished, already counted run: the advertisement
  // between runs is shown on the way out if one is due (stage 4a).
  const leaveFinishedRun = useLeaveFinishedRun();

  // Settle on mount. The session guards against a second settlement (remount /
  // Back), so this is safe to call unconditionally. results_view is logged once
  // here too (guarded by the same ref) so a remount can't re-log it.
  const settledRef = useRef(false);
  useEffect(() => {
    if (!matchingRun) {
      router.replace("/");
      return;
    }
    if (!settledRef.current) {
      settledRef.current = true;
      // Counted first; the save is cleared only once the best score is written.
      settleAndClearRun();
      track({ name: "results_view" });
    }
  }, [matchingRun, router, settleAndClearRun, track]);

  const handlePlayAgain = useCallback(() => {
    if (routeTransitionRef.current) {
      return;
    }
    routeTransitionRef.current = true;
    recordPlaytestAction("play_again");
    leaveFinishedRun(() => {
      if (!mountedRef.current) return;
      startNewRun();
      router.replace("/game");
    }, stillHere);
  }, [leaveFinishedRun, router, startNewRun, stillHere]);

  const handleHome = useCallback(() => {
    if (routeTransitionRef.current) {
      return;
    }
    routeTransitionRef.current = true;
    recordPlaytestAction("results_home");
    leaveFinishedRun(() => {
      if (mountedRef.current) router.replace("/");
    }, stillHere);
  }, [leaveFinishedRun, router, stillHere]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      handleHome();
      return true;
    });
    return () => subscription.remove();
  }, [handleHome]);

  if (!matchingRun) {
    return null;
  }

  return (
    <>
      <ResultsView
        stats={{
          score: state.score,
          bestCombo: state.bestCombo,
          linesCleared: state.linesCleared,
          piecesPlaced: state.piecesPlaced,
          piecesDefused: state.piecesDefused,
          explosions: state.explosions,
          rubbleCleared: state.rubbleCleared,
        }}
        bestScore={bestScoreFor(profile, state)}
        previousBest={bestBeforeRun(bestAtSettlement, profile, state)}
        classic={state.startedOnClassicRules === true}
        onPlayAgain={handlePlayAgain}
        onHome={handleHome}
        reducedMotion={reducedMotion}
      />
      <StatusBar style="light" />
    </>
  );
}

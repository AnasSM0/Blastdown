import { useCallback, useEffect, useRef } from "react";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { BackHandler, Share } from "react-native";

import { DailyResultsView } from "../src/components/DailyResults";
import { STREAK_MILESTONES, dailyVersionById } from "../src/config/daily";
import { useEffectiveReducedMotion } from "../src/hooks/useEffectiveReducedMotion";
import { useStreakRestore } from "../src/hooks/useStreakRestore";
import { useDaily } from "../src/state/DailyProvider";
import { useGameSession } from "../src/state/GameSessionProvider";
import { dailyStars } from "../src/domain/daily/dailyPuzzle";
import { shareLine } from "../src/ui/dailyCopy";

/** The Daily's results. The scored try was recorded by the Daily when it
 *  ended; this screen only shows it, and never touches the profile. */
export default function DailyResultsScreen() {
  const router = useRouter();
  const { controller, openPractice } = useGameSession();
  const daily = useDaily();
  const restore = useStreakRestore();
  const reducedMotion = useEffectiveReducedMotion();
  const state = controller.state;
  const run = state.daily;
  const finished = run !== undefined && state.status === "gameOver";
  const routeTransitionRef = useRef(false);
  // While the restore's advertisement is being asked for or shown, this
  // screen is not left (device playtest item D2).
  const rewardPending = restore.pending;

  const handleHome = useCallback(() => {
    if (routeTransitionRef.current || rewardPending) {
      return;
    }
    routeTransitionRef.current = true;
    router.replace("/");
  }, [rewardPending, router]);

  // Nothing to show without a finished Daily in the session.
  useEffect(() => {
    if (!finished) {
      handleHome();
    }
  }, [finished, handleHome]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      handleHome();
      return true;
    });
    return () => subscription.remove();
  }, [handleHome]);

  const handlePractice = useCallback(() => {
    if (routeTransitionRef.current || rewardPending) {
      return;
    }
    routeTransitionRef.current = true;
    void openPractice().then((opened) => {
      if (opened) {
        router.replace("/game");
      } else {
        routeTransitionRef.current = false;
      }
    });
  }, [openPractice, rewardPending, router]);

  const { setReminder } = daily;
  const handleReminder = useCallback(
    (yes: boolean) => {
      void setReminder(yes ? "on" : "off");
    },
    [setReminder],
  );

  if (!run || !finished) {
    return null;
  }

  const version = dailyVersionById(run.versionId);
  const pieceCount = version ? version.handCount * version.handSize : 0;
  // The same rule the Daily record used: the try's own version decides.
  const allPlaced = pieceCount > 0 && state.piecesPlaced >= pieceCount;
  const stars = version ? dailyStars(state.score, allPlaced, version) : 0;
  const allPlacedStar = version?.allPlacedStar === true && allPlaced;
  const practice = run.practice;
  const streakCount = daily.streak.current;
  const recorded = daily.results[run.date]?.finished === true;
  // "New streak: 1" only when an earlier streak had been played and ended.
  const restarted =
    streakCount === 1 &&
    Object.entries(daily.results).some(([date, result]) => date < run.date && result.finished);
  const milestone =
    !practice && recorded && (STREAK_MILESTONES as readonly number[]).includes(streakCount)
      ? streakCount
      : null;
  const offer = restore.offer;

  const handleShare = () => {
    void Share.share({ message: shareLine(run.date, stars, state.score, streakCount) }).catch(
      () => undefined,
    );
  };

  return (
    <>
      <DailyResultsView
        date={run.date}
        practice={practice}
        score={state.score}
        stars={stars}
        streak={practice ? null : { count: streakCount, restarted }}
        piecesPlaced={state.piecesPlaced}
        pieceCount={pieceCount}
        linesCleared={state.linesCleared}
        bestCombo={state.bestCombo}
        offer={offer ? { count: offer.count, endsToday: offer.lastDay === daily.today } : null}
        restoreFailed={restore.lastOutcome === "unavailable" || restore.lastOutcome === "error"}
        restorePending={restore.pending}
        askReminder={!practice && daily.reminder === "unasked"}
        milestone={milestone}
        allPlacedStar={allPlacedStar}
        onRestore={restore.restore}
        onReminder={handleReminder}
        onShare={handleShare}
        onPractice={handlePractice}
        onHome={handleHome}
        reducedMotion={reducedMotion}
      />
      <StatusBar style="light" />
    </>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";

import { HomeDailyCard, dailyCardIsPrimary } from "../src/components/DailyCard";
import { HomeScreenView } from "../src/components/HomeScreen";
import { RunConfirmationCard } from "../src/components/modals/RunConfirmationCard";
import { useEffectiveReducedMotion } from "../src/hooks/useEffectiveReducedMotion";
import { useOptionalDaily } from "../src/state/DailyProvider";
import { useOptionalRewardGate } from "../src/services/ads/AdServiceProvider";
import { useGameSession } from "../src/state/GameSessionProvider";
import { useProfile } from "../src/state/ProfileProvider";

export default function HomeScreen() {
  const router = useRouter();
  const {
    hydrated,
    canContinue,
    loaded: loadedRun,
    startNewRun,
    openNormal,
    openDaily,
    openPractice,
  } = useGameSession();
  const daily = useOptionalDaily();
  // While a reward advertisement (the streak restore) is being asked for or
  // shown, Home is not left: an advertisement never opens over another screen
  // (device playtest item D2).
  const rewardPending = useOptionalRewardGate()?.pending ?? false;
  const canAct = hydrated && !rewardPending;
  const { profile, loaded } = useProfile();
  const reducedMotion = useEffectiveReducedMotion();
  const [newGameConfirmation, setNewGameConfirmation] = useState<"closed" | "open">("closed");
  // Route replacement is asynchronous. This synchronous latch closes the gap
  // in which a second tap could start and persist a second session.
  const gameTransitionRef = useRef(false);
  // A new run asked for while a Daily try is held starts once the normal run
  // is back in the session, so the run it replaces is settled as before.
  const [newRunPending, setNewRunPending] = useState(false);
  const newRunStartedRef = useRef(false);
  useEffect(() => {
    if (newRunPending && loadedRun === "normal" && !newRunStartedRef.current) {
      newRunStartedRef.current = true;
      startNewRun();
      router.replace("/game");
    }
  }, [loadedRun, newRunPending, router, startNewRun]);

  // First run only: once the profile has loaded and shows the tutorial has
  // never been completed, send the player to it automatically. Guarded so it
  // fires once and never loops after completion returns here.
  const redirectedRef = useRef(false);
  useEffect(() => {
    if (loaded && !profile.tutorialCompleted && !redirectedRef.current) {
      redirectedRef.current = true;
      router.replace("/tutorial");
    }
  }, [loaded, profile.tutorialCompleted, router]);

  const openGame = useCallback(
    (mode: "new" | "continue") => {
      if (gameTransitionRef.current || !canAct || (mode === "continue" && !canContinue)) {
        return;
      }
      gameTransitionRef.current = true;
      if (loadedRun === "normal") {
        if (mode === "new") {
          startNewRun();
        }
        router.replace("/game");
        return;
      }
      void (async () => {
        // A Daily try held in the game is saved to its own slot first.
        await openNormal();
        if (mode === "new") {
          setNewRunPending(true);
        } else {
          router.replace("/game");
        }
      })();
    },
    [canAct, canContinue, loadedRun, openNormal, router, startNewRun],
  );

  const openDailyGame = useCallback(
    (kind: "daily" | "practice") => {
      if (gameTransitionRef.current || !canAct) {
        return;
      }
      gameTransitionRef.current = true;
      void (async () => {
        const opened = kind === "daily" ? await openDaily() : await openPractice();
        if (!opened) {
          gameTransitionRef.current = false;
          return;
        }
        router.replace("/game");
      })();
    },
    [canAct, openDaily, openPractice, router],
  );

  const handlePlay = useCallback(() => {
    if (!canAct || gameTransitionRef.current) {
      return;
    }
    if (canContinue) {
      setNewGameConfirmation("open");
      return;
    }
    openGame("new");
  }, [canAct, canContinue, openGame]);

  const handleContinue = useCallback(() => {
    openGame("continue");
  }, [openGame]);

  // Back closes the new-game question instead of leaving the app (device
  // playtest finding 9).
  useEffect(() => {
    if (newGameConfirmation !== "open") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setNewGameConfirmation("closed");
      return true;
    });
    return () => subscription.remove();
  }, [newGameConfirmation]);

  const handleConfirmNewGame = useCallback(() => {
    if (gameTransitionRef.current) {
      return;
    }
    setNewGameConfirmation("closed");
    openGame("new");
  }, [openGame]);

  return (
    <>
      <HomeScreenView
        bestScore={profile.bestScore}
        classicBestScore={profile.classicBestScore}
        actionsEnabled={canAct}
        canContinue={canContinue}
        onPlay={handlePlay}
        onContinue={handleContinue}
        onSettings={() => canAct && router.push("/settings")}
        onHowToPlay={() => canAct && router.push("/tutorial")}
        onProgress={() => canAct && router.push("/progress")}
        onPrivacy={() => canAct && router.push("/privacy")}
        reducedMotion={reducedMotion}
        primaryOutlined={daily !== null && dailyCardIsPrimary(daily.status)}
        dailyCard={
          daily ? (
            <HomeDailyCard
              disabled={!canAct}
              onOpen={openDailyGame}
              reducedMotion={reducedMotion}
            />
          ) : null
        }
      />
      {newGameConfirmation === "open" ? (
        <RunConfirmationCard
          kind="new-game"
          title="START A NEW GAME?"
          message="Your saved run will be replaced."
          confirmLabel="START NEW GAME"
          onConfirm={handleConfirmNewGame}
          onCancel={() => setNewGameConfirmation("closed")}
          reducedMotion={reducedMotion}
        />
      ) : null}
      <StatusBar style="light" />
    </>
  );
}

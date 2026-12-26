import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";

import { TutorialView } from "../src/components/Tutorial";
import { useAnalytics } from "../src/services/analytics";
import { useGameSession } from "../src/state/GameSessionProvider";
import { useProfile } from "../src/state/ProfileProvider";

/** Tutorial route. Completion (finish or explicit skip) is the only thing that
 *  persists `tutorialCompleted`; merely opening or replaying it never does.
 *  The view uses its own isolated controller, so it never touches the saved
 *  active run. Emits tutorial_start on entry, tutorial_step on each advance,
 *  and tutorial_complete / tutorial_skip on exit. For a first-time player the
 *  last button reads PLAY and starts their first run. */
export default function TutorialScreen() {
  const router = useRouter();
  const { profile, loaded, updateProfile } = useProfile();
  const { loaded: loadedRun, startNewRun } = useGameSession();
  const { track } = useAnalytics();

  // Whether this player had never finished the tutorial when it opened. Read
  // once, from the loaded profile: finishing it must not change the button.
  const [firstTime, setFirstTime] = useState<boolean | null>(() =>
    loaded ? !profile.tutorialCompleted : null,
  );
  if (firstTime === null && loaded) {
    setFirstTime(!profile.tutorialCompleted);
  }
  const startsFirstRun = firstTime === true;

  // Latest step viewed, so a skip logs which step it happened on.
  const currentStepRef = useRef(1);
  // The last button acts once: a second tap before the screen leaves would
  // start a second run (PLAY) and count the tutorial twice.
  const completedRef = useRef(false);

  useEffect(() => {
    track({ name: "tutorial_start" });
  }, [track]);

  const persistCompletion = useCallback(() => {
    void updateProfile((profile) =>
      profile.tutorialCompleted ? profile : { ...profile, tutorialCompleted: true },
    );
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [router, updateProfile]);

  const handleComplete = useCallback(() => {
    if (completedRef.current) {
      return;
    }
    completedRef.current = true;
    track({ name: "tutorial_complete" });
    if (startsFirstRun && loadedRun === "normal") {
      void updateProfile((current) =>
        current.tutorialCompleted ? current : { ...current, tutorialCompleted: true },
      );
      startNewRun();
      router.replace("/game");
      return;
    }
    persistCompletion();
  }, [loadedRun, persistCompletion, router, startNewRun, startsFirstRun, track, updateProfile]);

  const handleSkip = useCallback(() => {
    track({ name: "tutorial_skip", step: currentStepRef.current });
    persistCompletion();
  }, [persistCompletion, track]);

  const handleStepChange = useCallback(
    (stepId: number) => {
      currentStepRef.current = stepId;
      track({ name: "tutorial_step", step: stepId });
    },
    [track],
  );

  return (
    <>
      <TutorialView
        onComplete={handleComplete}
        onSkip={handleSkip}
        onStepChange={handleStepChange}
        finishLabel={startsFirstRun ? "PLAY" : "DONE"}
      />
      <StatusBar style="light" />
    </>
  );
}

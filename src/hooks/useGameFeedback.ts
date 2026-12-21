import { useCallback, useEffect, useMemo, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";

import type { GameEvent } from "../domain/events";
import type { GameState } from "../domain/gameTypes";
import { useAudioService } from "../services/audio/AudioServiceProvider";
import { resolveTurnFeedback, type SemanticFeedbackCue } from "../services/feedback";
import type { GoalMoment } from "../ui/runGoal";
import { useSettings } from "../state/SettingsProvider";
import { useFeedback } from "./useFeedback";

const AT_ONCE = () => 0;

type ObservedTurn = { sessionGeneration: number; turn: number };

function safely(action: () => void): void {
  try {
    action();
  } catch {
    // Feedback lifecycle must degrade to silence, never affect gameplay.
  }
}

/** Drives committed feedback and audio lifecycle from authoritative session
 * inputs. Mount/hydration establishes a baseline and emits nothing; only a
 * later turn in the same generation can produce a cue. */
export function useGameFeedback({
  sessionGeneration,
  turn,
  events,
  status,
  paused,
  combo,
  score,
  previousBest,
  goal = null,
  cueDelay = AT_ONCE,
}: {
  sessionGeneration: number;
  turn: number;
  events: readonly GameEvent[];
  status: GameState["status"];
  paused: boolean;
  combo: number;
  score: number;
  previousBest: number;
  goal?: GoalMoment | null;
  /** How long a cue waits for the picture it belongs to. */
  cueDelay?: (cue: SemanticFeedbackCue) => number;
}) {
  const audio = useAudioService();
  const { emit, suspend, resume } = useFeedback();
  const { settings, loaded } = useSettings();
  const observedRef = useRef<ObservedTurn>({ sessionGeneration, turn });
  const stateRef = useRef({ loaded, musicEnabled: settings.musicEnabled, paused, status });
  useEffect(() => {
    stateRef.current = { loaded, musicEnabled: settings.musicEnabled, paused, status };
  });

  // Cues still waiting for their picture. Leaving the run, pausing it or going
  // to the background drops them.
  const waitingRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const dropWaiting = useCallback(() => {
    waitingRef.current.forEach((timer) => clearTimeout(timer));
    waitingRef.current.clear();
  }, []);
  useEffect(() => dropWaiting, [dropWaiting, sessionGeneration]);
  useEffect(() => {
    if (paused) dropWaiting();
  }, [dropWaiting, paused]);

  useEffect(() => {
    const previous = observedRef.current;
    observedRef.current = { sessionGeneration, turn };
    if (sessionGeneration !== previous.sessionGeneration || turn <= previous.turn) return;
    // An undo takes back the move whose sound may still be waiting for its
    // picture, and that picture is gone.
    if (events.some((event) => event.type === "moveUndone")) {
      dropWaiting();
      return;
    }

    const resolved = resolveTurnFeedback({
      sessionGeneration,
      turn,
      events,
      combo,
      newBest: events.some((event) => event.type === "gameOver") && score > previousBest,
      goal,
    });
    if (!resolved) return;
    const { cue, identity, semitones } = resolved;
    const delay = cueDelay(cue);
    if (delay <= 0) {
      emit(cue, { identity, semitones });
      return;
    }
    const timer = setTimeout(() => {
      waitingRef.current.delete(timer);
      emit(cue, { identity, semitones });
    }, delay);
    waitingRef.current.add(timer);
  }, [
    combo,
    cueDelay,
    dropWaiting,
    emit,
    events,
    goal,
    previousBest,
    score,
    sessionGeneration,
    turn,
  ]);

  useEffect(() => {
    if (!loaded) return;
    if (!settings.musicEnabled) {
      safely(() => audio.stopMusic());
    } else if (paused || status === "gameOver") {
      safely(() => audio.pauseMusic());
    } else {
      safely(() => audio.startMusic());
    }
  }, [audio, loaded, paused, settings.musicEnabled, status]);

  const interrupt = useCallback(() => {
    dropWaiting();
    suspend();
  }, [dropWaiting, suspend]);
  const restore = useCallback(() => {
    resume();
    const current = stateRef.current;
    if (
      current.loaded &&
      current.musicEnabled &&
      !current.paused &&
      current.status !== "gameOver"
    ) {
      safely(() => audio.startMusic());
    }
  }, [audio, resume]);

  useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      if (next === "background" || next === "inactive") {
        interrupt();
      } else if (next === "active") {
        restore();
      }
    };
    const subscription = AppState.addEventListener("change", onChange);
    return () => subscription.remove();
  }, [interrupt, restore]);

  useEffect(
    () => () => {
      safely(() => audio.stopAll());
    },
    [audio],
  );

  return useMemo(() => ({ emit, interrupt, restore }), [emit, interrupt, restore]);
}

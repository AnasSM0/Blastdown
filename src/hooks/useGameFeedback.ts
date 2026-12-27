import { useCallback, useEffect, useMemo, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";

import type { GameEvent } from "../domain/events";
import type { GameState } from "../domain/gameTypes";
import { useAudioService } from "../services/audio/AudioServiceProvider";
import {
  resolveContinueFeedback,
  resolveTurnFeedback,
  type SemanticFeedbackCue,
} from "../services/feedback";
import type { GoalMoment } from "../ui/runGoal";
import { useSettings } from "../state/SettingsProvider";
import { useFeedback } from "./useFeedback";

const AT_ONCE = () => 0;

type ObservedTurn = { sessionGeneration: number; turn: number; events: readonly GameEvent[] };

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
  music = true,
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
  /** False for a screen that plays only its turn sounds (the tutorial): the
   *  music is never started, paused or stopped from here, so the screen opened
   *  next keeps its own. */
  music?: boolean;
}) {
  const audio = useAudioService();
  const { emit, suspend, resume } = useFeedback();
  const { settings, loaded } = useSettings();
  const observedRef = useRef<ObservedTurn>({ sessionGeneration, turn, events });
  const stateRef = useRef({ loaded, musicEnabled: settings.musicEnabled, paused, status, music });
  useEffect(() => {
    stateRef.current = { loaded, musicEnabled: settings.musicEnabled, paused, status, music };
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

  // One cue, held back until its picture appears when the picture comes later.
  const play = useCallback(
    (cue: SemanticFeedbackCue, identity: string, semitones: number | undefined) => {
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
    },
    [cueDelay, emit],
  );

  useEffect(() => {
    const previous = observedRef.current;
    observedRef.current = { sessionGeneration, turn, events };
    if (sessionGeneration !== previous.sessionGeneration || turn < previous.turn) return;
    if (turn === previous.turn) {
      // The continue's blast (stage 4a) comes without a turn: it is heard once,
      // when its events arrive, as the clear it is.
      const blast = events.find((event) => event.type === "reviveApplied");
      if (events === previous.events || !blast) return;
      const resolved = resolveContinueFeedback({
        sessionGeneration,
        turn,
        rows: blast.rows,
        columns: blast.columns,
      });
      if (resolved) play(resolved.cue, resolved.identity, resolved.semitones);
      return;
    }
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
    play(resolved.cue, resolved.identity, resolved.semitones);
  }, [combo, dropWaiting, events, goal, play, previousBest, score, sessionGeneration, turn]);

  useEffect(() => {
    if (!loaded || !music) return;
    if (!settings.musicEnabled) {
      safely(() => audio.stopMusic());
    } else if (paused || status === "gameOver") {
      safely(() => audio.pauseMusic());
    } else {
      safely(() => audio.startMusic());
    }
  }, [audio, loaded, music, paused, settings.musicEnabled, status]);

  const interrupt = useCallback(() => {
    dropWaiting();
    suspend();
  }, [dropWaiting, suspend]);
  const restore = useCallback(() => {
    resume();
    const current = stateRef.current;
    if (
      current.music &&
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
      if (music) safely(() => audio.stopAll());
    },
    [audio, music],
  );

  return useMemo(() => ({ emit, interrupt, restore }), [emit, interrupt, restore]);
}

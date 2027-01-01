import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { dailyPuzzleFor } from "../domain/daily/dailyPuzzle";
import { createDailyGameState } from "../domain/game";
import type { GameState } from "../domain/gameTypes";
import { canRevive } from "../domain/selectors";
import { useGameController, type GameController } from "../hooks/useGameController";
import {
  useGamePersistence,
  type HydrationState,
  type LoadedRun,
} from "../hooks/useGamePersistence";
import { useAnalytics } from "../services/analytics/AnalyticsServiceProvider";
import type { AnalyticsEvent } from "../services/analytics/types";
import {
  bestScoreFor,
  runId,
  settleRun,
  type BestAtSettlement,
} from "../services/profile/settlement";
import { useOptionalDaily } from "./DailyProvider";
import { useProfile } from "./ProfileProvider";

export type GameSession = {
  /** The single app-lifetime controller shared by Home and the game screen. */
  controller: GameController;
  /** Explicit active-run persistence decision lifecycle. */
  hydrationState: HydrationState;
  /** True once persistence has restored (or confirmed no) saved run. */
  hydrated: boolean;
  /** True once the player has started a run this session. */
  hasActiveRun: boolean;
  /** True when a started normal run is still in progress (drives Continue),
   *  whichever run the controller holds. */
  canContinue: boolean;
  /** Which run the controller holds: the normal run, the scored Daily try, or
   *  a Daily practice try. */
  loaded: LoadedRun;
  /** Hold the scored Daily try: the one in progress, or a new one for today.
   *  Does nothing when no scored try can be opened. Resolves to whether the
   *  scored try is now held. */
  openDaily: () => Promise<boolean>;
  /** Hold a practice try of a Daily whose scored try is recorded. Never saved.
   *  Resolves to whether one is now held. */
  openPractice: () => Promise<boolean>;
  /** Hold the normal run again, saving the Daily try first. */
  openNormal: () => Promise<void>;
  /** Monotonic app-lifetime identity for transient UI isolation. Hydrating an
   * existing run preserves it; every deliberate fresh run increments it. */
  sessionGeneration: number;
  /** Begin a fresh seeded run and mark the session active. */
  startNewRun: () => void;
  /** Clear the saved run and mark the session inactive (End Run / settlement). */
  clearActiveRun: () => void;
  /** Await the newest authoritative active-run snapshot before a critical
   * lifecycle transition such as opening rewarded native UI. */
  flushActiveRun: () => Promise<void>;
  /** Save a later version of the held run now, before the game shows it. */
  saveRunCopy: (state: GameState) => Promise<void>;
  /** Settle the current run into the profile exactly once (best score and
   *  cumulative V1 stats). Runs by itself when the run ends. Idempotent across remount/Back/repeat calls.
   *  A Daily try is never settled: it touches no profile. Resolves to whether
   *  the profile holding it was saved; a repeat call gives the same answer.
   *  `givenUp`: the player is throwing the run away, so after a minute's play
   *  it counts for the pace of advertisements between runs (owner decision of
   *  2027-01-01). Only the first call for a run decides. */
  settleCurrentRun: (options?: SettleOptions) => Promise<boolean>;
  /** Settle the normal run (ended, or given up), then clear its save, but
   *  only once the profile is saved and only while that run is still the one
   *  held. A failed write leaves the run saved, to be settled at the next
   *  launch (playtest finding F8). */
  settleAndClearRun: (options?: SettleOptions) => void;
  /** Whether `state`'s run has already been counted in this session. */
  isRunCounted: (state: GameState) => boolean;
  /** The best the last run settled here was measured against, read just
   *  before its score was saved. See `bestBeforeRun`. */
  bestAtSettlement: BestAtSettlement | null;
};

const GameSessionContext = createContext<GameSession | null>(null);

/** The terminal event of a normal run, with its final totals. */
function runEndEvent(state: GameState): AnalyticsEvent {
  return {
    name: "run_end",
    score: state.score,
    turn: state.turn,
    bestCombo: state.bestCombo,
    linesCleared: state.linesCleared,
    piecesPlaced: state.piecesPlaced,
    piecesDefused: state.piecesDefused,
    explosions: state.explosions,
    rubbleCleared: state.rubbleCleared,
    durationMs: Math.max(0, state.lastUpdatedAt - state.startedAt),
  };
}

/** How a run is being settled. */
export type SettleOptions = { givenUp?: boolean };

export function GameSessionProvider({ children }: { children: ReactNode }) {
  const { profile, loaded: profileLoaded, updateProfile } = useProfile();
  // App-lifetime guard so a run settles once even if Results remounts or Back
  // re-enters it. A new run has a new id and settles on its own. Also tells a
  // first run apart: once any run has settled here, the next one is not first,
  // even before the profile shows it.
  const settledRunIdRef = useRef<string | null>(null);
  // The settlement of the run last settled here, and whether its profile saved.
  const settlementRef = useRef<{ id: string; saved: Promise<boolean> } | null>(null);
  // A player's very first run: the profile is known and no run has ever ended
  // on this phone. An unloaded profile answers no. Read through refs, so the
  // answer is current when a run is created in the middle of an event.
  const firstRunKnownRef = useRef({ loaded: profileLoaded, totalRuns: profile.totalRuns });
  useEffect(() => {
    firstRunKnownRef.current = { loaded: profileLoaded, totalRuns: profile.totalRuns };
  }, [profileLoaded, profile.totalRuns]);
  const isFirstRun = useCallback(
    () =>
      firstRunKnownRef.current.loaded &&
      firstRunKnownRef.current.totalRuns === 0 &&
      settledRunIdRef.current === null,
    [],
  );
  const controller = useGameController({ isFirstRun });
  const { track } = useAnalytics();
  const daily = useOptionalDaily();

  // A finished run found at launch is settled; the profile ignores a repeat. Its
  // end is logged here only if it was never counted: a run closed while its
  // continue was still on offer. One counted before the app closed already
  // logged its end. The updater can run again, so it only notes the answer.
  const settleFoundRun = useCallback(
    async (state: GameState) => {
      let notYetCounted = false;
      const saved = await updateProfile((profile) => {
        notYetCounted = profile.lastSettledRunId !== runId(state);
        return settleRun(profile, state, Date.now()).profile;
      });
      if (notYetCounted && !state.daily) {
        track(runEndEvent(state));
      }
      return saved;
    },
    [track, updateProfile],
  );
  const {
    hydrationState,
    hydrated,
    hasActiveRun,
    canContinue,
    startNewRun: startPersistedRun,
    clearActiveRun,
    flushActiveRun,
    loaded,
    loadNormal,
    loadDaily,
    readDailySlot,
    clearDailySlot,
    holdNormalSlot,
    saveRunCopy,
  } = useGamePersistence(controller, { onFinishedRunFound: settleFoundRun });

  const sessionGenerationRef = useRef(0);
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const loadedNowRef = useRef(loaded);
  useEffect(() => {
    loadedNowRef.current = loaded;
  }, [loaded]);
  const [bestAtSettlement, setBestAtSettlement] = useState<BestAtSettlement | null>(null);

  const settleCurrentRun = useCallback(
    (options: SettleOptions = {}): Promise<boolean> => {
      const state = controller.state;
      if (state.daily) {
        return Promise.resolve(false);
      }
      const id = runId(state);
      if (settledRunIdRef.current === id) {
        return settlementRef.current?.id === id
          ? settlementRef.current.saved
          : Promise.resolve(true);
      }
      settledRunIdRef.current = id;
      const saved = updateProfile((profile) => {
        // Kept aside for the ending and the results: only beating it is a new best.
        setBestAtSettlement({ runId: id, best: bestScoreFor(profile, state) });
        return settleRun(profile, state, Date.now(), options).profile;
      }).catch(() => false);
      settlementRef.current = { id, saved };
      // run_end fires from the same once-per-run guard as settlement, so restart /
      // Back / remount can never double-log the terminal event.
      track(runEndEvent(state));
      return saved;
    },
    [controller, track, updateProfile],
  );

  // Settle as soon as the run ends rather than when Results opens, so closing
  // the app on the game-over screen cannot lose a best score. A run that may
  // still continue is not over yet: it is counted when the player leaves it
  // (PLAY AGAIN, see results) or, if the game is closed on its panel, at the
  // next launch, which finds it saved at game over.
  const endedState = controller.state;
  const runEnded =
    loaded === "normal" &&
    hasActiveRun &&
    endedState.status === "gameOver" &&
    !canRevive(endedState);
  useEffect(() => {
    if (runEnded) {
      settleCurrentRun();
    }
  }, [runEnded, settleCurrentRun]);

  // A run started before the profile loaded could not know whether it was the
  // player's first. Once the profile is known, a first run that nothing has been
  // placed in yet is made again with the mark. A run opened from a save is never
  // made again, and this happens at most once.
  const unknownFirstRunRef = useRef(false);
  useEffect(() => {
    if (!profileLoaded || !unknownFirstRunRef.current) {
      return;
    }
    unknownFirstRunRef.current = false;
    const state = controller.state;
    if (
      isFirstRun() &&
      loaded === "normal" &&
      hasActiveRun &&
      state.daily === undefined &&
      state.firstRun !== true &&
      state.piecesPlaced === 0
    ) {
      controller.restart();
    }
  }, [controller, hasActiveRun, isFirstRun, loaded, profileLoaded]);

  // Begin a fresh run and log run_start once per start (Play / Play Again are
  // distinct, user-initiated starts, so each is its own event). A run that the
  // new one replaces still counts if anything was placed.
  const startNewRun = useCallback(() => {
    if (loaded === "normal" && hasActiveRun && controller.state.piecesPlaced > 0) {
      settleCurrentRun();
    }
    holdNormalSlot();
    const nextGeneration = sessionGenerationRef.current + 1;
    sessionGenerationRef.current = nextGeneration;
    setSessionGeneration(nextGeneration);
    startPersistedRun();
    unknownFirstRunRef.current = !firstRunKnownRef.current.loaded;
    track({ name: "run_start" });
  }, [
    controller,
    hasActiveRun,
    holdNormalSlot,
    loaded,
    settleCurrentRun,
    startPersistedRun,
    track,
  ]);

  // Daily tries. A scored try lives in its own save slot; a practice try is
  // never saved. Neither starts or ends a normal run, nor touches the profile.
  const scoredTryDate = daily?.scoredTryDate ?? null;
  const practiceDate = daily?.practiceDate ?? null;
  const noteTryStarted = daily?.noteTryStarted;
  const recordScoredTry = daily?.recordScoredTry;
  const switchingRef = useRef(false);

  const openDaily = useCallback(async (): Promise<boolean> => {
    const held = controller.state.daily;
    if (switchingRef.current || scoredTryDate === null || !noteTryStarted) {
      return false;
    }
    if (loaded === "daily" && held?.date === scoredTryDate) {
      return controller.state.status !== "gameOver";
    }
    switchingRef.current = true;
    try {
      const saved = await readDailySlot();
      if (saved?.daily?.date === scoredTryDate && saved.status !== "gameOver") {
        await loadDaily(saved, "daily");
        return true;
      }
      const puzzle = dailyPuzzleFor(scoredTryDate);
      await loadDaily(createDailyGameState(puzzle, false, Date.now()), "daily");
      noteTryStarted(scoredTryDate);
      track({ name: "daily_start", verified: puzzle.verified });
      return true;
    } finally {
      switchingRef.current = false;
    }
  }, [controller, loadDaily, loaded, noteTryStarted, readDailySlot, scoredTryDate, track]);

  const openPractice = useCallback(async (): Promise<boolean> => {
    if (switchingRef.current || practiceDate === null) {
      return false;
    }
    switchingRef.current = true;
    try {
      const puzzle = dailyPuzzleFor(practiceDate);
      await loadDaily(createDailyGameState(puzzle, true, Date.now()), "practice");
      track({ name: "daily_practice_start" });
      return true;
    } finally {
      switchingRef.current = false;
    }
  }, [loadDaily, practiceDate, track]);

  const openNormal = useCallback(async (): Promise<void> => {
    if (switchingRef.current) {
      return;
    }
    switchingRef.current = true;
    try {
      await loadNormal();
    } finally {
      switchingRef.current = false;
    }
  }, [loadNormal]);

  // A scored try that ends is recorded once, then leaves its slot. The Daily
  // record ignores a repeat, so a refresh that finds it first does no harm.
  const recordedTryRef = useRef<GameState | null>(null);
  const scoredTryEnded =
    loaded === "daily" &&
    controller.state.status === "gameOver" &&
    controller.state.daily !== undefined &&
    !controller.state.daily.practice;
  useEffect(() => {
    if (!scoredTryEnded || !recordScoredTry) {
      return;
    }
    const ended = controller.state;
    if (recordedTryRef.current === ended) {
      return;
    }
    recordedTryRef.current = ended;
    // The try leaves its slot only once its result is saved (playtest finding
    // F8); otherwise the Daily records it from the slot at the next refresh.
    void recordScoredTry(ended)
      .then((saved) => (saved ? clearDailySlot() : undefined))
      .catch(() => {});
  }, [clearDailySlot, controller.state, recordScoredTry, scoredTryEnded]);

  const settleAndClearRun = useCallback(
    (options: SettleOptions = {}): void => {
      if (controller.state.daily) {
        return;
      }
      const generation = sessionGenerationRef.current;
      void settleCurrentRun(options).then((saved) => {
        // No new run has started and the normal run is still held.
        if (
          saved &&
          sessionGenerationRef.current === generation &&
          loadedNowRef.current === "normal"
        ) {
          clearActiveRun();
        }
      });
    },
    [clearActiveRun, controller, settleCurrentRun],
  );

  const isRunCounted = useCallback(
    (state: GameState): boolean => settledRunIdRef.current === runId(state),
    [],
  );

  const value = useMemo<GameSession>(
    () => ({
      controller,
      hydrationState,
      hydrated,
      hasActiveRun,
      canContinue,
      loaded,
      openDaily,
      openPractice,
      openNormal,
      sessionGeneration,
      startNewRun,
      clearActiveRun,
      flushActiveRun,
      saveRunCopy,
      settleCurrentRun,
      settleAndClearRun,
      isRunCounted,
      bestAtSettlement,
    }),
    [
      controller,
      hydrationState,
      hydrated,
      hasActiveRun,
      canContinue,
      loaded,
      openDaily,
      openPractice,
      openNormal,
      sessionGeneration,
      startNewRun,
      clearActiveRun,
      flushActiveRun,
      saveRunCopy,
      settleCurrentRun,
      settleAndClearRun,
      isRunCounted,
      bestAtSettlement,
    ],
  );

  return <GameSessionContext.Provider value={value}>{children}</GameSessionContext.Provider>;
}

export function useGameSession(): GameSession {
  const session = useContext(GameSessionContext);
  if (!session) {
    throw new Error("useGameSession must be used within a GameSessionProvider");
  }
  return session;
}

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

import type { GameState } from "../domain/gameTypes";
import type { GameController } from "./useGameController";
import { reportCaught } from "../services/diagnostics/reportError";
import {
  createActiveRunPersister,
  loadActiveRun,
  type ActiveRunPersister,
} from "../services/storage/activeRunStorage";
import { useStorageService } from "../services/storage/StorageServiceProvider";

/** Which run the controller holds: the normal run, the scored Daily try, or a
 *  Daily practice try (never saved). */
export type LoadedRun = "normal" | "daily" | "practice";

/** A run is resumable ("Continue") only while it is genuinely unfinished. */
function isUnfinished(status: string): boolean {
  return status === "playing";
}

/** The persister reports an operation failure exactly once. React effects and
 *  event handlers still attach a rejection handler so a handled persistence
 *  failure never becomes an unhandled promise rejection. */
function ignoreReportedFailure(operation: Promise<void>): void {
  void operation.catch(() => {
    // createActiveRunPersister already reported this operation once.
  });
}

export type HydrationState = "pending" | "hydrated";

export type GamePersistence = {
  /** Explicit initial-read lifecycle. A failed read still settles to hydrated,
   *  meaning "the decision is complete", not "a saved run was found". */
  hydrationState: HydrationState;
  /** True once the initial load has resolved (restored run or confirmed none).
   *  Guards the save effect so the fresh initial controller state never
   *  overwrites a saved run before it is read. */
  hydrated: boolean;
  /** True while a started run exists this session (drives Continue). */
  hasActiveRun: boolean;
  /** True only for a started, still-unfinished run. */
  canContinue: boolean;
  /** Begin a fresh run and mark the session active (replaces any saved run). */
  startNewRun: () => void;
  /** Clear the saved run and mark the session inactive (End Run / settlement). */
  clearActiveRun: () => void;
  /** Await an authoritative save of the current run at a lifecycle boundary.
   * Storage failures are already reported and do not block the caller. */
  flushActiveRun: () => Promise<void>;
  /** Which run the controller holds. */
  loaded: LoadedRun;
  /** Save the run the controller holds, then put the normal run back in it. */
  loadNormal: () => Promise<void>;
  /** Save the run the controller holds, then hold a Daily try instead. */
  loadDaily: (state: GameState, kind: "daily" | "practice") => Promise<void>;
  /** The scored Daily try saved in its slot, if any. */
  readDailySlot: () => Promise<GameState | null>;
  /** Clear the Daily slot, after its try is recorded. Ordered after its saves. */
  clearDailySlot: () => Promise<void>;
  /** Hold the normal run again without loading it, before a fresh normal run
   *  replaces whatever the normal slot held. */
  holdNormalSlot: () => void;
  /** Save `state`, a later version of the held run, to its slot now, before
   *  the game shows it (a reward earned under an advertisement, device
   *  playtest item D3). */
  saveRunCopy: (state: GameState) => Promise<void>;
};

/** Wires a game controller to persistent active-run storage: restores a valid
 *  unfinished run on launch, saves after every state change once hydrated,
 *  and flushes on app background. A finished run stays saved until Results or a
 *  new run replaces it, so a run whose app was closed on the game-over screen is
 *  handed to `onFinishedRunFound` at the next launch. All writes go
 *  through a serialized coalescing persister, so a stale async write can never
 *  overwrite a newer save. */
export function useGamePersistence(
  controller: GameController,
  options: {
    now?: () => number;
    /** Settle a finished run found at launch. Resolves to whether its score was
     *  saved; the run is kept for the next launch when it was not. */
    onFinishedRunFound?: (state: GameState) => Promise<boolean>;
  } = {},
): GamePersistence {
  const storage = useStorageService();
  const { state, hydrate, restart, readState } = controller;

  const [hydrationState, setHydrationState] = useState<HydrationState>("pending");
  const [hasActiveRun, setHasActiveRun] = useState(false);
  const [loaded, setLoaded] = useState<LoadedRun>("normal");
  const loadedRef = useRef<LoadedRun>("normal");
  /** Whether the normal slot holds an unfinished run while a Daily is held. */
  const [normalWaiting, setNormalWaiting] = useState(false);
  const hydrationResolvedRef = useRef(false);
  const hydrationGenerationRef = useRef(0);
  const hydrated = hydrationState === "hydrated";

  // Lazily created once; storage identity is stable for the provider lifetime.
  const [persister] = useState<ActiveRunPersister>(() =>
    createActiveRunPersister(storage, options.now ?? Date.now),
  );
  const [dailyPersister] = useState<ActiveRunPersister>(() =>
    createActiveRunPersister(storage, options.now ?? Date.now, "daily"),
  );

  // Latest state/active flag mirrored into refs (written in an effect, not
  // during render) so the AppState listener can flush the current run without
  // re-subscribing on every change.
  const stateRef = useRef(state);
  const activeRef = useRef(hasActiveRun);
  const onFinishedRunFoundRef = useRef(options.onFinishedRunFound);
  useEffect(() => {
    onFinishedRunFoundRef.current = options.onFinishedRunFound;
    stateRef.current = state;
    activeRef.current = hasActiveRun;
  });

  const completeHydration = useCallback(() => {
    if (hydrationResolvedRef.current) {
      return;
    }
    hydrationResolvedRef.current = true;
    setHydrationState("hydrated");
  }, []);

  // Restore once per hook lifecycle. The generation guard invalidates a late
  // callback after unmount or after a fresh run deliberately supersedes the
  // pending read.
  useEffect(() => {
    const generation = hydrationGenerationRef.current + 1;
    hydrationGenerationRef.current = generation;
    let mounted = true;
    const isCurrent = () =>
      mounted && hydrationGenerationRef.current === generation && !hydrationResolvedRef.current;

    void (async () => {
      try {
        const saved = await loadActiveRun(storage);
        if (!isCurrent()) {
          return;
        }
        if (saved && isUnfinished(saved.state.status)) {
          hydrate(saved.state);
          setHasActiveRun(true);
        } else if (saved) {
          // The app closed after the run ended. Settling is safe to repeat, so
          // the run is removed only once its score is saved, and never after a
          // new run has taken its place. This does not hold up the launch.
          const settled =
            saved.state.status === "gameOver"
              ? onFinishedRunFoundRef.current?.(saved.state)
              : undefined;
          void (settled ?? Promise.resolve(true)).then((scoreSaved) => {
            if (scoreSaved && !activeRef.current) {
              ignoreReportedFailure(persister.clear());
            }
          });
        }
      } catch (error) {
        if (isCurrent()) {
          reportCaught("persistence", error, { operation: "load_active_run" });
        }
      } finally {
        if (mounted && hydrationGenerationRef.current === generation) {
          completeHydration();
        }
      }
    })();

    return () => {
      mounted = false;
      hydrationGenerationRef.current += 1;
    };
  }, [completeHydration, hydrate, persister, storage]);

  // An ended try was saved by the effect below as it ended, and leaves its slot
  // once it is recorded; a later save at a switch or a flush must not put it back.
  const saveDailyTry = useCallback(
    (daily: GameState): Promise<void> =>
      daily.status === "gameOver" ? Promise.resolve() : dailyPersister.save(daily),
    [dailyPersister],
  );

  // Persist on every state change once hydrated and a run is active, including
  // the final one, so a finished run survives the app closing before Results.
  // A Daily try is saved to its own slot; a practice try is never saved. Each
  // persister also refuses a run that does not belong in its slot.
  useEffect(() => {
    if (loaded === "normal" && hydrated && hasActiveRun) {
      ignoreReportedFailure(persister.save(state));
    } else if (loaded === "daily") {
      ignoreReportedFailure(dailyPersister.save(state));
    }
  }, [hydrated, hasActiveRun, state, persister, dailyPersister, loaded]);

  // Flush the current run when the app leaves the foreground.
  useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      if (next !== "background" && next !== "inactive") {
        return;
      }
      if (loadedRef.current === "daily") {
        ignoreReportedFailure(saveDailyTry(stateRef.current).then(() => dailyPersister.flush()));
      } else if (loadedRef.current === "normal" && activeRef.current) {
        // AppState cannot keep Android alive, but this starts an explicit
        // authoritative flush and observes its failure. Device process-kill
        // durability still requires physical QA.
        ignoreReportedFailure(persister.save(stateRef.current).then(() => persister.flush()));
      }
    };
    const subscription = AppState.addEventListener("change", onChange);
    return () => subscription.remove();
  }, [persister, dailyPersister, saveDailyTry]);

  const setLoadedRun = useCallback((next: LoadedRun) => {
    loadedRef.current = next;
    setLoaded(next);
  }, []);

  /** Save the held run to its slot and wait for the write. */
  const saveHeld = useCallback(async (): Promise<void> => {
    try {
      if (loadedRef.current === "daily") {
        await saveDailyTry(stateRef.current);
      } else if (loadedRef.current === "normal" && activeRef.current) {
        await persister.save(stateRef.current);
      }
    } catch {
      // Already reported by the persister.
    }
  }, [persister, saveDailyTry]);

  const loadDaily = useCallback(
    async (daily: GameState, kind: "daily" | "practice"): Promise<void> => {
      if (loadedRef.current === "normal") {
        setNormalWaiting(activeRef.current && isUnfinished(stateRef.current.status));
      }
      await saveHeld();
      stateRef.current = daily;
      hydrate(daily);
      setLoadedRun(kind);
    },
    [hydrate, saveHeld, setLoadedRun],
  );

  const loadNormal = useCallback(async (): Promise<void> => {
    if (loadedRef.current === "normal") {
      return;
    }
    await saveHeld();
    let saved: GameState | null = null;
    try {
      saved = (await loadActiveRun(storage))?.state ?? null;
    } catch (error) {
      reportCaught("persistence", error, { operation: "load_active_run" });
    }
    if (saved) {
      stateRef.current = saved;
      hydrate(saved);
    }
    activeRef.current = saved !== null;
    setHasActiveRun(saved !== null);
    setNormalWaiting(false);
    setLoadedRun("normal");
  }, [hydrate, saveHeld, setLoadedRun, storage]);

  const readDailySlot = useCallback(async (): Promise<GameState | null> => {
    try {
      await dailyPersister.flush();
    } catch {
      // Already reported by the persister.
    }
    try {
      return (await loadActiveRun(storage, "daily"))?.state ?? null;
    } catch (error) {
      reportCaught("persistence", error, { operation: "load_daily_run" });
      return null;
    }
  }, [dailyPersister, storage]);

  const clearDailySlot = useCallback(async (): Promise<void> => {
    try {
      await dailyPersister.clear();
    } catch {
      // Already reported by the persister.
    }
  }, [dailyPersister]);

  const holdNormalSlot = useCallback(() => {
    if (loadedRef.current !== "normal") {
      setNormalWaiting(false);
      setLoadedRun("normal");
    }
  }, [setLoadedRun]);

  const startNewRun = useCallback(() => {
    if (!hydrationResolvedRef.current) {
      // A programmatic/stale Home action is allowed to choose New Run
      // deterministically. It completes the decision and invalidates the
      // pending read so that saved state can never overwrite the fresh run.
      hydrationGenerationRef.current += 1;
      completeHydration();
    }
    restart();
    setHasActiveRun(true);
  }, [completeHydration, restart]);

  // Ending a run clears the normal slot only while the normal run is held; a
  // Daily try leaves its slot once it is recorded.
  const clearActiveRun = useCallback(() => {
    if (loadedRef.current !== "normal") {
      return;
    }
    ignoreReportedFailure(persister.clear());
    setHasActiveRun(false);
  }, [persister]);

  const flushActiveRun = useCallback(async (): Promise<void> => {
    // The run as it is now, not as last drawn: a reward applied at Google's
    // earned event is saved before the next render (device playtest item D3).
    const live = readState();
    try {
      if (loadedRef.current === "daily") {
        await saveDailyTry(live);
        await dailyPersister.flush();
      } else if (loadedRef.current === "practice") {
        await persister.flush();
      } else if (activeRef.current || hasActiveRun) {
        // Enqueue the live run, then await the whole drain. A newer operation
        // queued before the drain finishes is included.
        await persister.save(live);
      } else {
        await persister.flush();
      }
    } catch {
      // The persister reports each failed operation exactly once. Lifecycle
      // callers must remain usable after the attempted durability boundary.
    }
  }, [dailyPersister, hasActiveRun, persister, readState, saveDailyTry]);

  const saveRunCopy = useCallback(
    async (copy: GameState): Promise<void> => {
      try {
        if (loadedRef.current === "daily") {
          await saveDailyTry(copy);
          await dailyPersister.flush();
        } else if (loadedRef.current === "normal" && (activeRef.current || hasActiveRun)) {
          await persister.save(copy);
        }
      } catch {
        // Already reported by the persister.
      }
    },
    [dailyPersister, hasActiveRun, persister, saveDailyTry],
  );

  // Continue always means the normal run, whichever run is held.
  const canContinue =
    loaded === "normal" ? hasActiveRun && isUnfinished(state.status) : normalWaiting;

  return {
    hydrationState,
    hydrated,
    hasActiveRun,
    canContinue,
    startNewRun,
    clearActiveRun,
    flushActiveRun,
    loaded,
    loadNormal,
    loadDaily,
    readDailySlot,
    clearDailySlot,
    holdNormalSlot,
    saveRunCopy,
  };
}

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
  const { state, hydrate, restart } = controller;

  const [hydrationState, setHydrationState] = useState<HydrationState>("pending");
  const [hasActiveRun, setHasActiveRun] = useState(false);
  const hydrationResolvedRef = useRef(false);
  const hydrationGenerationRef = useRef(0);
  const hydrated = hydrationState === "hydrated";

  // Lazily created once; storage identity is stable for the provider lifetime.
  const [persister] = useState<ActiveRunPersister>(() =>
    createActiveRunPersister(storage, options.now ?? Date.now),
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

  // Persist on every state change once hydrated and a run is active, including
  // the final one, so a finished run survives the app closing before Results.
  useEffect(() => {
    if (hydrated && hasActiveRun) {
      ignoreReportedFailure(persister.save(state));
    }
  }, [hydrated, hasActiveRun, state, persister]);

  // Flush the current run when the app leaves the foreground.
  useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      if ((next === "background" || next === "inactive") && activeRef.current) {
        // AppState cannot keep Android alive, but this starts an explicit
        // authoritative flush and observes its failure. Device process-kill
        // durability still requires physical QA.
        ignoreReportedFailure(persister.save(stateRef.current).then(() => persister.flush()));
      }
    };
    const subscription = AppState.addEventListener("change", onChange);
    return () => subscription.remove();
  }, [persister]);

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

  const clearActiveRun = useCallback(() => {
    ignoreReportedFailure(persister.clear());
    setHasActiveRun(false);
  }, [persister]);

  const flushActiveRun = useCallback(async (): Promise<void> => {
    try {
      if (hasActiveRun) {
        // Enqueue the state from this committed render, then await the whole
        // drain. A newer operation queued before the drain finishes is included.
        await persister.save(state);
      } else {
        await persister.flush();
      }
    } catch {
      // The persister reports each failed operation exactly once. Lifecycle
      // callers must remain usable after the attempted durability boundary.
    }
  }, [hasActiveRun, persister, state]);

  const canContinue = hasActiveRun && isUnfinished(state.status);

  return {
    hydrationState,
    hydrated,
    hasActiveRun,
    canContinue,
    startNewRun,
    clearActiveRun,
    flushActiveRun,
  };
}

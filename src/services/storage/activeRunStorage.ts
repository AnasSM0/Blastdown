import type { GameState } from "../../domain/gameTypes";
import { reportCaught } from "../diagnostics/reportError";
import { STORAGE_KEYS } from "./keys";
import { ACTIVE_RUN_SCHEMA_VERSION, inspectActiveRun, type PersistedActiveRun } from "./schemas";
import type { StorageService } from "./StorageService";

/** Where a run is kept: the normal run in progress, or the scored Daily try in
 *  progress. Practice tries are never saved. */
export type RunSlot = "normal" | "daily";

const SLOT_KEYS: Record<RunSlot, string> = {
  normal: STORAGE_KEYS.activeRun,
  daily: STORAGE_KEYS.dailyRun,
};

/** Whether a run belongs in a slot: a normal run in the normal slot, a scored
 *  Daily try in the Daily slot. Neither slot ever holds the other's run. */
export function belongsInSlot(state: GameState, slot: RunSlot): boolean {
  return slot === "normal" ? state.daily === undefined : state.daily?.practice === false;
}

/** Load and validate the saved run. Returns null on missing/corrupt/
 *  incompatible data (the caller starts fresh). */
export async function loadActiveRun(
  storage: StorageService,
  slot: RunSlot = "normal",
): Promise<PersistedActiveRun | null> {
  const raw = await storage.getItem(SLOT_KEYS[slot]);
  const parsed = inspectActiveRun(raw);
  if (parsed.kind === "valid" && belongsInSlot(parsed.value.state, slot)) {
    return parsed.value;
  }
  if (parsed.kind === "missing") {
    return null;
  }

  reportCaught("persistence", new Error("Invalid active-run payload"), {
    operation: "load_active_run",
    reason: parsed.kind === "invalid" ? parsed.reason : "wrong_slot",
  });
  try {
    await clearActiveRun(storage, slot);
  } catch (error) {
    // Cleanup is best-effort and never blocks hydration. A later valid save
    // still replaces the corrupt record through the normal writer.
    reportCaught("persistence", error, { operation: "cleanup_active_run" });
  }
  return null;
}

export async function clearActiveRun(
  storage: StorageService,
  slot: RunSlot = "normal",
): Promise<void> {
  await storage.removeItem(SLOT_KEYS[slot]);
}

/** Write one run envelope. `seq` is monotonic per persister so a later read
 *  can tell newer from older; the persister below guarantees ordering. */
export async function writeActiveRun(
  storage: StorageService,
  state: GameState,
  seq: number,
  savedAt: number,
  slot: RunSlot = "normal",
): Promise<void> {
  const envelope: PersistedActiveRun = {
    schemaVersion: ACTIVE_RUN_SCHEMA_VERSION,
    seq,
    savedAt,
    state,
  };
  await storage.setItem(SLOT_KEYS[slot], JSON.stringify(envelope));
}

type Op = { kind: "save"; state: GameState } | { kind: "clear" };

export type ActiveRunPersister = {
  /** Queue a save of `state`. Coalesces with any not-yet-written op so only
   *  the newest survives — an older state can never land after a newer one. */
  save: (state: GameState) => Promise<void>;
  /** Queue a clear (End Run / settlement), ordered against saves. */
  clear: () => Promise<void>;
  /** Resolves once the queue is drained — used for background-flush. */
  whenIdle: () => Promise<void>;
  /** Explicit durability boundary. Resolves/rejects with the current drain,
   * including the newest operation queued before that drain completes. */
  flush: () => Promise<void>;
  /** Highest sequence number written so far (diagnostics/tests). */
  readonly seq: number;
};

/** Serialized, coalescing writer for the active run. All saves/clears pass
 *  through a single drain loop, so writes complete strictly in request order
 *  and a stale async write can never overwrite a newer save (BUILD_SPEC.md
 *  §6.10 "save the updated active run", and the stale-write requirement). */
export function createActiveRunPersister(
  storage: StorageService,
  now: () => number = Date.now,
  slot: RunSlot = "normal",
): ActiveRunPersister {
  let seq = 0;
  let pending: Op | null = null;
  let running: Promise<void> | null = null;

  async function drain(): Promise<void> {
    let firstFailure: unknown;
    let failed = false;
    try {
      while (pending !== null) {
        const op = pending;
        pending = null;
        try {
          if (op.kind === "clear") {
            await clearActiveRun(storage, slot);
          } else {
            const nextSeq = seq + 1;
            await writeActiveRun(storage, op.state, nextSeq, now(), slot);
            seq = nextSeq;
          }
        } catch (error) {
          reportCaught("persistence", error, {
            operation: op.kind === "clear" ? "clear_active_run" : "save_active_run",
          });
          if (!failed) {
            failed = true;
            firstFailure = error;
          }
          // Do not retry the failed operation. A newer operation that was
          // queued while it was in flight may still drain once.
        }
      }
      if (failed) {
        throw firstFailure;
      }
    } finally {
      // A rejected set/remove must never leave the persister permanently
      // attached to a rejected promise. The next enqueue starts a fresh drain.
      running = null;
    }
  }

  function enqueue(op: Op): Promise<void> {
    // Newest op wins: an unwritten save/clear is replaced before it reaches
    // storage, which is exactly what makes stale overwrites impossible.
    pending = op;
    if (!running) {
      running = drain();
    }
    return running;
  }

  return {
    // A run that does not belong in this slot is never written to it.
    save: (state) =>
      belongsInSlot(state, slot)
        ? enqueue({ kind: "save", state })
        : (running ?? Promise.resolve()),
    clear: () => enqueue({ kind: "clear" }),
    whenIdle: () => running ?? Promise.resolve(),
    flush: () => running ?? Promise.resolve(),
    get seq() {
      return seq;
    },
  };
}

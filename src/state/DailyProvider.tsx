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
import { InteractionManager } from "react-native";

import { dailyVersionById } from "../config/daily";
import { daysBetween, type DailyDate } from "../domain/daily/dailyDate";
import { dailyPuzzleFor, dailyStars } from "../domain/daily/dailyPuzzle";
import { isTryPastGrace, resolveDailyDate, type ClockReading } from "../domain/daily/dateGuard";
import {
  EMPTY_STREAK,
  streakAfterFinish,
  streakAfterRemoval,
  streakAfterRestore,
  streakView,
  type StreakOffer,
  type StreakView,
} from "../domain/daily/streak";
import type { GameState } from "../domain/gameTypes";
import { dailyPiecesLeft } from "../domain/selectors";
import { useDailyClock } from "../hooks/useDailyClock";
import { useAnalytics } from "../services/analytics/AnalyticsServiceProvider";
import { createDeviceClock, type ClockService } from "../services/clock";
import { reportCaught } from "../services/diagnostics/reportError";
import {
  getDefaultReminderService,
  planReminders,
  type ReminderService,
} from "../services/reminder";
import { clearActiveRun, loadActiveRun } from "../services/storage/activeRunStorage";
import { loadDaily, saveDaily } from "../services/storage/dailyStorage";
import type { DailyResult, PersistedDaily, ReminderChoice } from "../services/storage/schemas";
import { useStorageService } from "../services/storage/StorageServiceProvider";

export type DailyStatus = "loading" | "locked" | "ready" | "inProgress" | "done";

export type DailyContextValue = {
  status: DailyStatus;
  /** The guarded date; null while in doubt or before the first check. */
  today: DailyDate | null;
  /** The date of the try in progress; differs from today between midnight and 03:00. */
  tryDate: DailyDate | null;
  todayResult: DailyResult | null;
  streak: StreakView;
  reminder: ReminderChoice;
  /** The date a scored try would be opened for now: the try in progress, or
   *  today's when none is and today is not yet done. Null otherwise. */
  scoredTryDate: DailyDate | null;
  /** The date whose puzzle can be practised: one whose scored try is recorded. */
  practiceDate: DailyDate | null;
  /** The last date the guard confirmed; shown while the date is in doubt. */
  latestDate: DailyDate | null;
  /** Every kept result, for the week row. */
  results: Readonly<Record<DailyDate, DailyResult>>;
  /** Pieces left in the scored try saved in its slot, as last read. */
  tryPiecesLeft: number | null;
  /** Reads the clock and applies the guard. */
  refresh: () => Promise<void>;
  /** Restore the streak after an earned reward. `honour` is the offer shown
   *  when the advertisement started. */
  restoreStreak: (honour?: StreakOffer) => Promise<void>;
  setReminder: (choice: "on" | "off") => Promise<void>;
  /** Record a scored try that has ended. Once per date, whoever calls it.
   *  Resolves to whether the record holding it is saved, so its slot is
   *  cleared only then (playtest finding F8). */
  recordScoredTry: (state: GameState) => Promise<boolean>;
  /** The game session opened a new scored try for `date`. */
  noteTryStarted: (date: DailyDate) => void;
};

const DailyContext = createContext<DailyContextValue | null>(null);

const EMPTY_VIEW: StreakView = { current: 0, longest: 0, restore: null };
const EMPTY_RESULTS: Readonly<Record<DailyDate, DailyResult>> = {};

function latestFinished(results: Readonly<Record<DailyDate, DailyResult>>): DailyDate | null {
  const dates = Object.keys(results)
    .filter((date) => results[date].finished)
    .sort();
  return dates[dates.length - 1] ?? null;
}

/**
 * Owns the Daily's record, its guarded date and the streak. Never touches the
 * profile. The game session tells it when a scored try starts and ends.
 */
export function DailyProvider({
  children,
  clock: clockProp,
  reminders: remindersProp,
}: {
  children: ReactNode;
  clock?: ClockService;
  reminders?: ReminderService;
}) {
  const storage = useStorageService();
  const { track } = useAnalytics();
  const [clock] = useState<ClockService>(() => clockProp ?? createDeviceClock());
  const [reminders] = useState<ReminderService>(() => remindersProp ?? getDefaultReminderService());
  const readingRef = useRef<ClockReading | null>(null);
  const reminderChainRef = useRef<Promise<void>>(Promise.resolve());

  const [record, setRecord] = useState<PersistedDaily | null>(null);
  const recordRef = useRef<PersistedDaily | null>(null);
  const loadedRef = useRef<Promise<PersistedDaily> | null>(null);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());
  // Whether the record held here has changes the last write failed to save.
  const unsavedRef = useRef(false);
  const refreshChainRef = useRef<Promise<void>>(Promise.resolve());

  const [checked, setChecked] = useState(false);
  const [today, setToday] = useState<DailyDate | null>(null);
  // The newest guarded date, for a reward that arrives after a refresh.
  const todayRef = useRef<DailyDate | null>(null);
  const offersLoggedRef = useRef(new Set<string>());
  const [openTry, setOpenTry] = useState<DailyDate | null>(null);
  const [tryPiecesLeft, setTryPiecesLeft] = useState<number | null>(null);
  const notedTryRef = useRef<DailyDate | null>(null);
  const [puzzleReadyFor, setPuzzleReadyFor] = useState<DailyDate | null>(null);
  const doubtTrackedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadRecord = useCallback((): Promise<PersistedDaily> => {
    if (!loadedRef.current) {
      const read: Promise<PersistedDaily> = loadDaily(storage).then(
        (loaded) => {
          recordRef.current = loaded;
          if (mountedRef.current) setRecord(loaded);
          return loaded;
        },
        (error: unknown) => {
          // A failed read is forgotten, so the next one reads again (playtest
          // finding F9).
          if (loadedRef.current === read) loadedRef.current = null;
          throw error;
        },
      );
      loadedRef.current = read;
    }
    return loadedRef.current;
  }, [storage]);

  /** Replace the record and queue its write; writes land in order. Resolves
   *  to whether this write was saved. Each write holds the whole record, so a
   *  later one that succeeds also saves what an earlier failed one held. */
  const commit = useCallback(
    (next: PersistedDaily): Promise<boolean> => {
      recordRef.current = next;
      if (mountedRef.current) setRecord(next);
      const write = writeChainRef.current.then(() => saveDaily(storage, next));
      const saved = write.then(
        () => {
          if (recordRef.current === next) unsavedRef.current = false;
          return true;
        },
        (error: unknown) => {
          unsavedRef.current = true;
          reportCaught("persistence", error, { operation: "save_daily" });
          return false;
        },
      );
      writeChainRef.current = saved.then(() => undefined);
      return saved;
    },
    [storage],
  );

  /** Waits until every write queued so far, and any queued meanwhile, has
   *  finished (second review of the device items, M5). */
  const settledWrites = useCallback(async (): Promise<void> => {
    let tail: Promise<void>;
    do {
      tail = writeChainRef.current;
      await tail;
    } while (tail !== writeChainRef.current);
  }, []);

  /** Bring the scheduled reminders in line with the choice and today's
   *  result. Runs one at a time, so a cancel never lands inside a reschedule. */
  const syncReminders = useCallback((): Promise<void> => {
    const run = async (): Promise<void> => {
      const current = recordRef.current;
      if (!current || current.reminder === "unasked") return;
      try {
        if (current.reminder === "off") {
          await reminders.replaceAll([]);
          return;
        }
        const reading = readingRef.current;
        const date = todayRef.current;
        // While the date is in doubt the reminders already set are kept.
        if (!reading || date === null) return;
        const now = reading.netMs ?? reading.wallMs;
        const done = current.results[date] !== undefined;
        await reminders.replaceAll(planReminders(now, reading.utcOffsetMinutes, done));
      } catch (error) {
        reportCaught("persistence", error, { operation: "schedule_reminders" });
      }
    };
    const next = reminderChainRef.current.then(run);
    reminderChainRef.current = next;
    return next;
  }, [reminders]);

  const recordScoredTry = useCallback(
    async (state: GameState): Promise<boolean> => {
      const run = state.daily;
      if (!run || run.practice) return true;
      const current = recordRef.current ?? (await loadRecord());
      if (notedTryRef.current === run.date) notedTryRef.current = null;
      if (mountedRef.current) setOpenTry((open) => (open === run.date ? null : open));
      // Already recorded: saved, unless the write that held it failed, in
      // which case the whole record is written again. A write still on its way
      // is waited for first, so it is never taken as saved before it is.
      if (current.results[run.date]) {
        await settledWrites();
        return unsavedRef.current ? commit(recordRef.current ?? current) : true;
      }
      // The try's own version decides its stars, never the date it ends on.
      const version = dailyVersionById(run.versionId);
      const pieceCount = version ? version.handCount * version.handSize : 0;
      const allPlaced = state.piecesPlaced >= pieceCount && pieceCount > 0;
      const stars = version ? dailyStars(state.score, allPlaced, version) : 0;
      const finish = streakAfterFinish(current.streak, run.date);
      const result: DailyResult = { score: state.score, stars, finished: true, allPlaced };
      const saved = await commit({
        ...current,
        results: { ...current.results, [run.date]: result },
        streak: finish.streak,
      });
      track({
        name: "daily_finish",
        score: state.score,
        stars,
        allPlaced,
        freezeUsed: state.rewardedFreezeUses > 0,
        defuseUsed: state.rewardedDefuseUses > 0,
        undoUsed: state.undoUses > 0,
      });
      if (finish.milestone !== null) {
        track({ name: "streak_milestone", days: finish.milestone });
      }
      if (finish.broke) {
        track({
          name: "streak_broken",
          days: finish.broke.count,
          missedDays: finish.broke.missedDays,
        });
      }
      void syncReminders();
      return saved;
    },
    [commit, loadRecord, settledWrites, syncReminders, track],
  );

  /** Close a try whose grace has passed: its score as it stood, not finished,
   *  and no streak. */
  const closeExpiredTry = useCallback(
    async (state: GameState): Promise<boolean> => {
      const run = state.daily;
      if (!run || run.practice) return true;
      const loaded = recordRef.current ?? (await loadRecord());
      // A write still on its way is waited for, so it is never taken as saved
      // before it is; the newest record is used after it.
      await settledWrites();
      const current = recordRef.current ?? loaded;
      if (current.results[run.date]) {
        if (notedTryRef.current === run.date) notedTryRef.current = null;
        return !unsavedRef.current || commit(current);
      }
      const version = dailyVersionById(run.versionId);
      const saved = await commit({
        ...current,
        results: {
          ...current.results,
          [run.date]: {
            score: state.score,
            stars: version ? dailyStars(state.score, false, version) : 0,
            finished: false,
            allPlaced: false,
          },
        },
      });
      track({ name: "daily_try_expired" });
      if (notedTryRef.current === run.date) notedTryRef.current = null;
      return saved;
    },
    [commit, loadRecord, settledWrites, track],
  );

  const runRefresh = useCallback(async (): Promise<void> => {
    try {
      await (recordRef.current ? Promise.resolve() : loadRecord());
    } catch (error) {
      // Read again at the next refresh (playtest finding F9).
      reportCaught("persistence", error, { operation: "load_daily" });
      return;
    }
    let reading: ClockReading;
    try {
      reading = await clock.read();
    } catch (error) {
      reportCaught("persistence", error, { operation: "daily_clock" });
      return;
    }
    // Read the record only now: the clock may have waited seconds for internet
    // time, and a restore, a reminder choice or a result saved meanwhile must
    // not be written over by an older copy.
    const current = recordRef.current;
    if (!current) return;
    const guarded = resolveDailyDate(current.guard, reading);
    let next: PersistedDaily = { ...current, guard: guarded.guard };
    const ceiling = guarded.removeResultsAfter;
    if (ceiling !== null) {
      const removed = Object.keys(next.results).filter((date) => daysBetween(ceiling, date) > 0);
      if (removed.length > 0) {
        const results = { ...next.results };
        for (const date of removed) delete results[date];
        const removedFinished = removed.filter((date) => next.results[date].finished);
        next = {
          ...next,
          results,
          streak: streakAfterRemoval(next.streak, removedFinished, latestFinished(results)),
        };
      }
    }
    if (JSON.stringify(next) !== JSON.stringify(current)) {
      await commit(next);
    }

    const todayDate = guarded.today;
    if (todayDate === null && !doubtTrackedRef.current) {
      doubtTrackedRef.current = true;
      track({ name: "daily_date_doubt" });
    }

    // The scored try in its slot: record a finished one, close one past its
    // grace, or note one still open. Nothing is closed while the date is in
    // doubt.
    let slotTry: DailyDate | null = null;
    let slotPiecesLeft: number | null = null;
    try {
      const saved = await loadActiveRun(storage, "daily");
      const run = saved?.state.daily;
      if (saved && run) {
        // A try leaves its slot only once the record holding it is saved
        // (playtest finding F8); otherwise it is settled again next time.
        if (saved.state.status === "gameOver") {
          if (await recordScoredTry(saved.state)) await clearActiveRun(storage, "daily");
        } else if (isTryPastGrace(run.date, guarded, reading.utcOffsetMinutes)) {
          if (await closeExpiredTry(saved.state)) await clearActiveRun(storage, "daily");
        } else {
          slotTry = run.date;
          slotPiecesLeft = dailyPiecesLeft(saved.state);
        }
      }
    } catch (error) {
      reportCaught("persistence", error, { operation: "load_daily_run" });
    }

    todayRef.current = todayDate;
    readingRef.current = reading;
    // The card never waits on the notification library.
    void syncReminders();
    if (!mountedRef.current) return;
    setTryPiecesLeft(slotPiecesLeft);
    const open = slotTry ?? notedTryRef.current;
    setOpenTry(open && !recordRef.current?.results[open] ? open : null);
    setToday(todayDate);
    setChecked(true);
  }, [clock, closeExpiredTry, commit, loadRecord, recordScoredTry, storage, syncReminders, track]);

  const refresh = useCallback((): Promise<void> => {
    const run = refreshChainRef.current.then(runRefresh, runRefresh);
    refreshChainRef.current = run.catch(() => undefined);
    return run;
  }, [runRefresh]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useDailyClock(refresh);

  // Build today's puzzle after the first frames, so Home never waits on it.
  useEffect(() => {
    if (today === null || puzzleReadyFor === today) return;
    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(() => {
      dailyPuzzleFor(today);
      if (!cancelled && mountedRef.current) setPuzzleReadyFor(today);
    });
    return () => {
      cancelled = true;
      task.cancel?.();
    };
  }, [today, puzzleReadyFor]);

  const noteTryStarted = useCallback((date: DailyDate) => {
    notedTryRef.current = date;
    setOpenTry(date);
  }, []);

  const restoreStreak = useCallback(
    async (honour?: StreakOffer): Promise<void> => {
      const current = recordRef.current ?? (await loadRecord());
      const date = todayRef.current;
      if (date === null) return;
      const streak = streakAfterRestore(current.streak, date, honour);
      if (streak !== current.streak) {
        await commit({ ...current, streak });
      }
    },
    [commit, loadRecord],
  );

  // The answer being made, if any: a second tap while Android's permission
  // question is up asks nothing more (device playtest finding 15).
  const reminderAnswerRef = useRef<Promise<void> | null>(null);
  const answerReminder = useCallback(
    async (choice: "on" | "off"): Promise<void> => {
      await (recordRef.current ? Promise.resolve() : loadRecord());
      let stored: "on" | "off" = choice;
      let answer: "on" | "off" | "denied" = choice;
      if (choice === "on") {
        let granted = false;
        try {
          granted = await reminders.requestPermission();
        } catch (error) {
          reportCaught("persistence", error, { operation: "reminder_permission" });
        }
        if (!granted) {
          stored = "off";
          answer = "denied";
        }
      }
      const current = recordRef.current ?? (await loadRecord());
      if (current.reminder !== stored) {
        await commit({ ...current, reminder: stored });
      }
      track({ name: "reminder_answer", answer });
      await syncReminders();
    },
    [commit, loadRecord, reminders, syncReminders, track],
  );
  const setReminder = useCallback(
    (choice: "on" | "off"): Promise<void> => {
      if (reminderAnswerRef.current) return reminderAnswerRef.current;
      const answering = answerReminder(choice).finally(() => {
        reminderAnswerRef.current = null;
      });
      reminderAnswerRef.current = answering;
      return answering;
    },
    [answerReminder],
  );

  const results = record?.results ?? EMPTY_RESULTS;
  const todayResult = today !== null ? (results[today] ?? null) : null;
  const status: DailyStatus =
    !checked || record === null
      ? "loading"
      : today === null
        ? "locked"
        : openTry !== null
          ? "inProgress"
          : todayResult !== null
            ? "done"
            : puzzleReadyFor !== today
              ? "loading"
              : "ready";
  const latestDate = record?.guard.latestDate ?? null;
  const viewDate = today ?? latestDate;
  const streak = useMemo<StreakView>(() => {
    const viewed =
      record && viewDate ? streakView(record.streak ?? EMPTY_STREAK, viewDate) : EMPTY_VIEW;
    // While the date is in doubt a restore could not be applied, so none is offered.
    return today === null && viewed.restore ? { ...viewed, restore: null } : viewed;
  }, [record, viewDate, today]);
  const practiceDate =
    today !== null
      ? todayResult !== null
        ? today
        : null
      : latestDate !== null && results[latestDate]
        ? latestDate
        : null;
  const scoredTryDate = openTry ?? (status === "ready" ? today : null);

  // Every screen shows the same offer, so it is logged here: once per offer
  // per launch.
  const offerKey = streak.restore ? `${streak.restore.count}:${streak.restore.lastDay}` : null;
  useEffect(() => {
    if (offerKey !== null && !offersLoggedRef.current.has(offerKey)) {
      offersLoggedRef.current.add(offerKey);
      track({ name: "streak_restore_offer" });
    }
  }, [offerKey, track]);

  const value = useMemo<DailyContextValue>(
    () => ({
      status,
      today,
      tryDate: openTry,
      todayResult,
      streak,
      reminder: record?.reminder ?? "unasked",
      scoredTryDate,
      practiceDate,
      latestDate,
      results,
      tryPiecesLeft,
      refresh,
      restoreStreak,
      setReminder,
      recordScoredTry,
      noteTryStarted,
    }),
    [
      status,
      today,
      openTry,
      todayResult,
      streak,
      record?.reminder,
      scoredTryDate,
      practiceDate,
      latestDate,
      results,
      tryPiecesLeft,
      refresh,
      restoreStreak,
      setReminder,
      recordScoredTry,
      noteTryStarted,
    ],
  );

  return <DailyContext.Provider value={value}>{children}</DailyContext.Provider>;
}

export function useDaily(): DailyContextValue {
  const daily = useContext(DailyContext);
  if (!daily) {
    throw new Error("useDaily must be used within a DailyProvider");
  }
  return daily;
}

/** The Daily, or null where no DailyProvider is mounted (older tests, tools). */
export function useOptionalDaily(): DailyContextValue | null {
  return useContext(DailyContext);
}

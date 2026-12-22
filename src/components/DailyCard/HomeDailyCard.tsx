import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { daysBetween, toDailyDate } from "../../domain/daily/dailyDate";
import { dailyPiecesLeft } from "../../domain/selectors";
import { useStreakRestore } from "../../hooks/useStreakRestore";
import { useDaily } from "../../state/DailyProvider";
import { useGameSession } from "../../state/GameSessionProvider";
import { msUntilNextPuzzle, weekDots } from "../../ui/dailyCopy";
import { DailyCard } from "./DailyCard";

type HomeDailyCardProps = {
  disabled: boolean;
  onOpen: (kind: "daily" | "practice") => void;
  reducedMotion?: boolean;
};

function localDate(epochMs: number): string {
  return toDailyDate(epochMs, -new Date(epochMs).getTimezoneOffset());
}

/** The Daily card wired to the Daily, the game session and the restore ad. */
export function HomeDailyCard({ disabled, onOpen, reducedMotion }: HomeDailyCardProps) {
  const daily = useDaily();
  const { loaded, controller } = useGameSession();
  const restore = useStreakRestore();
  const { refresh } = daily;
  // The clock for "Next puzzle in", read on focus and once a minute.
  const [now, setNow] = useState(() => Date.now());

  // What the timer needs from the latest render, without restarting it.
  const latest = useRef({ status: daily.status, today: daily.today });
  useEffect(() => {
    latest.current = { status: daily.status, today: daily.today };
  }, [daily.status, daily.today]);
  const inFlight = useRef(false);
  const ask = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    void refresh()
      .catch(() => undefined)
      .finally(() => {
        inFlight.current = false;
      });
  }, [refresh]);

  // A date that turned while the app sat on another screen shows on return.
  // While Home is in front it keeps asking once a minute until the guard has
  // given the phone's date, or while the date is in doubt, so a card left
  // open across midnight turns over and a locked card unlocks once online.
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      ask();
      const timer = setInterval(() => {
        const next = Date.now();
        setNow(next);
        const { status, today } = latest.current;
        const behind = today !== null && daysBetween(today, localDate(next)) > 0;
        if (status === "locked" || behind) {
          ask();
        }
      }, 60_000);
      return () => clearInterval(timer);
    }, [ask]),
  );

  const date = daily.today ?? daily.latestDate;
  const piecesLeft =
    loaded === "daily" && controller.state.daily
      ? dailyPiecesLeft(controller.state)
      : daily.tryPiecesLeft;
  const offer = restore.offer;

  return (
    <DailyCard
      status={daily.status}
      date={date}
      streak={daily.streak.current}
      week={date ? weekDots(date, daily.results) : null}
      piecesLeft={piecesLeft}
      todayResult={daily.todayResult}
      nextPuzzleMs={msUntilNextPuzzle(now, -new Date(now).getTimezoneOffset())}
      canPractice={daily.practiceDate !== null}
      offer={offer ? { count: offer.count, endsToday: offer.lastDay === daily.today } : null}
      restoreFailed={restore.lastOutcome === "unavailable" || restore.lastOutcome === "error"}
      restorePending={restore.pending}
      disabled={disabled}
      onPlay={() => onOpen("daily")}
      onContinue={() => onOpen("daily")}
      onPractice={() => onOpen("practice")}
      onRestore={restore.restore}
      reducedMotion={reducedMotion}
    />
  );
}

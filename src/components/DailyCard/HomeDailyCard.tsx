import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { toDailyDate } from "../../domain/daily/dailyDate";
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

  // A date that turned while the app sat on another screen shows on return.
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      void refresh();
    }, [refresh]),
  );
  // Left open across midnight, the card asks for the new date.
  const shownDateRef = useRef<string | null>(null);
  useEffect(() => {
    shownDateRef.current = localDate(Date.now());
    const timer = setInterval(() => {
      const next = Date.now();
      setNow(next);
      const date = localDate(next);
      if (date !== shownDateRef.current) {
        shownDateRef.current = date;
        void refresh();
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [refresh]);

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

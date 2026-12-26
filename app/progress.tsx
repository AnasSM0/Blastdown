import { useCallback, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";

import { ProgressView } from "../src/components/Progress/ProgressView";
import { toDailyDate, type DailyDate } from "../src/domain/daily/dailyDate";
import type { DailyResult } from "../src/services/storage/schemas";
import { useEffectiveReducedMotion } from "../src/hooks/useEffectiveReducedMotion";
import { useOptionalDaily } from "../src/state/DailyProvider";
import { useProfile } from "../src/state/ProfileProvider";

const NO_RESULTS: Readonly<Record<DailyDate, DailyResult>> = {};

/** The phone's own date, for the calendar only while the Daily has not yet
 *  confirmed one. Nothing is saved from it. */
function phoneDate(): DailyDate {
  const now = Date.now();
  return toDailyDate(now, -new Date(now).getTimezoneOffset());
}

/** My Progress, opened from Home. Reads the profile and the Daily record;
 *  writes nothing and sends nothing. */
export default function ProgressScreen() {
  const router = useRouter();
  const { profile } = useProfile();
  const daily = useOptionalDaily();
  const reducedMotion = useEffectiveReducedMotion();
  // The guarded date the Daily card shows; before the first check, the phone's.
  const [fallbackDate] = useState(phoneDate);
  const today = daily?.today ?? daily?.latestDate ?? fallbackDate;

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [router]);

  return (
    <>
      <ProgressView
        profile={profile}
        results={daily?.results ?? NO_RESULTS}
        streak={{ current: daily?.streak.current ?? 0, longest: daily?.streak.longest ?? 0 }}
        today={today}
        onBack={handleBack}
        reducedMotion={reducedMotion}
      />
      <StatusBar style="light" />
    </>
  );
}

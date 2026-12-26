import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { DailyDate } from "../../domain/daily/dailyDate";
import type { DailyResult, PersistedProfile } from "../../services/storage/schemas";
import { calendarMonths, type CalendarDay } from "../../ui/progressCalendar";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { PressableFeedback } from "../PressableFeedback";
import { ReactorBackground } from "../ReactorBackground";

type ProgressViewProps = {
  profile: PersistedProfile;
  /** Every kept Daily result. */
  results: Readonly<Record<DailyDate, DailyResult>>;
  /** The Daily streak as the game shows it today. */
  streak: { current: number; longest: number };
  today: DailyDate;
  onBack: () => void;
  reducedMotion?: boolean;
};

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const n = (value: number) => value.toLocaleString("en-US");
const days = (count: number) => `${n(count)} ${count === 1 ? "day" : "days"}`;

/** What a screen reader hears for one calendar day. */
function dayLabel(day: CalendarDay): string {
  const name = `${day.day} ${MONTH_NAMES[Number(day.date.slice(5, 7)) - 1]}`;
  const what =
    day.state === "stars"
      ? `${day.stars} ${day.stars === 1 ? "star" : "stars"}`
      : day.state === "started"
        ? "started"
        : "nothing kept";
  return day.today ? `${name}, today, ${what}` : `${name}, ${what}`;
}

/** What a day shows: its stars, a ring for a try that was started, or nothing. */
function dayMark(day: CalendarDay): string {
  if (day.state === "started") {
    return "○";
  }
  if (day.state === "stars") {
    return day.stars > 0 ? "★".repeat(day.stars) : "✓";
  }
  return "";
}

/** My Progress: the Daily streak, the Daily calendar one month at a time
 *  (newest first) and the lifetime totals of normal runs. Shows what the phone
 *  already keeps; saves and sends nothing. */
export function ProgressView({
  profile,
  results,
  streak,
  today,
  onBack,
  reducedMotion,
}: ProgressViewProps) {
  const months = useMemo(() => calendarMonths(results, today), [results, today]);
  const [shown, setShown] = useState(0);
  const monthIndex = Math.min(shown, months.length - 1);
  const month = months[monthIndex];
  const newest = monthIndex === 0;
  const oldest = monthIndex === months.length - 1;

  const totals: [string, string, string][] = [
    ["runs-played", "Runs played", n(profile.totalRuns)],
    ["pieces-placed", "Pieces placed", n(profile.piecesPlaced)],
    ["lines-cleared", "Lines cleared", n(profile.linesCleared)],
    ["fuses-defused", "Fuses defused", n(profile.piecesDefused)],
    ["best-combo", "Best combo", `x${n(profile.bestCombo)}`],
    ["best-score", "Best score", n(profile.bestScore)],
  ];

  return (
    <View style={styles.screen} testID="progress-screen">
      <ReactorBackground />
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <View style={styles.header}>
          <PressableFeedback
            onPress={onBack}
            reducedMotion={reducedMotion}
            pressStyle="scale"
            accessibilityRole="button"
            accessibilityLabel="Back"
            testID="progress-back"
            hitSlop={8}
            style={styles.backHit}
          >
            <Text style={styles.back}>‹</Text>
          </PressableFeedback>
          <Text style={styles.title} accessibilityRole="header">
            MY PROGRESS
          </Text>
          <View style={styles.backSpacer} />
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          <View style={styles.streakRow}>
            <Text style={styles.streak} testID="progress-streak">
              {`Streak ${days(streak.current)}`}
            </Text>
            <Text style={styles.streak} testID="progress-longest">
              {`Longest ${days(streak.longest)}`}
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.monthRow}>
              <PressableFeedback
                onPress={() => setShown(Math.min(monthIndex + 1, months.length - 1))}
                disabled={oldest}
                reducedMotion={reducedMotion}
                accessibilityRole="button"
                accessibilityLabel="Older month"
                accessibilityState={{ disabled: oldest }}
                testID="progress-older-month"
                hitSlop={8}
                style={[styles.monthStep, oldest && styles.monthStepOff]}
              >
                <Text style={styles.monthArrow}>‹</Text>
              </PressableFeedback>
              <Text style={styles.monthTitle} testID="progress-month-title">
                {month.title}
              </Text>
              <PressableFeedback
                onPress={() => setShown(Math.max(monthIndex - 1, 0))}
                disabled={newest}
                reducedMotion={reducedMotion}
                accessibilityRole="button"
                accessibilityLabel="Newer month"
                accessibilityState={{ disabled: newest }}
                testID="progress-newer-month"
                hitSlop={8}
                style={[styles.monthStep, newest && styles.monthStepOff]}
              >
                <Text style={styles.monthArrow}>›</Text>
              </PressableFeedback>
            </View>
            <View style={styles.week}>
              {WEEKDAYS.map((weekday) => (
                <Text key={weekday} style={styles.weekday}>
                  {weekday}
                </Text>
              ))}
            </View>
            {month.weeks.map((week, row) => (
              <View key={`${month.title}-${row}`} style={styles.week}>
                {week.map((day, column) =>
                  day ? (
                    <View
                      key={day.date}
                      style={[styles.day, day.today && styles.today]}
                      accessible
                      accessibilityLabel={dayLabel(day)}
                      testID={`progress-day-${day.date}`}
                    >
                      <Text style={styles.dayNumber}>{day.day}</Text>
                      <Text style={styles.dayMark} numberOfLines={1} adjustsFontSizeToFit>
                        {dayMark(day)}
                      </Text>
                    </View>
                  ) : (
                    <View key={`pad-${row}-${column}`} style={styles.day} />
                  ),
                )}
              </View>
            ))}
          </View>

          <View style={styles.section} testID="progress-totals">
            <Text style={styles.sectionLabel}>IN NORMAL RUNS</Text>
            <View style={styles.card}>
              {totals.map(([id, label, value]) => (
                <View key={id} style={styles.totalRow} testID={`progress-total-${id}`}>
                  <Text style={styles.totalLabel}>{label}</Text>
                  <Text style={styles.totalValue}>{value}</Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.appBackground,
  },
  safe: {
    flex: 1,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backHit: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceBg,
    alignItems: "center",
    justifyContent: "center",
  },
  back: {
    ...typography.scoreMobile,
    fontSize: 30,
    lineHeight: 32,
    color: colors.onSurface,
  },
  backSpacer: {
    width: 44,
  },
  title: {
    ...typography.title,
    fontSize: 26,
    lineHeight: 32,
    color: colors.onSurface,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: spacing.lg,
    paddingBottom: spacing.xl,
  },
  streakRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xs,
  },
  streak: {
    ...typography.buttonText,
    color: colors.onSurface,
  },
  card: {
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.md,
    gap: spacing.xs,
  },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  monthStep: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  monthStepOff: {
    opacity: 0.3,
  },
  monthArrow: {
    ...typography.numericValue,
    fontSize: 26,
    color: colors.onSurface,
  },
  monthTitle: {
    ...typography.buttonText,
    color: colors.onSurface,
  },
  week: {
    flexDirection: "row",
  },
  weekday: {
    ...typography.labelCaps,
    flex: 1,
    textAlign: "center",
    color: colors.onSurfaceVariant,
  },
  day: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.button,
  },
  today: {
    borderWidth: 1,
    borderColor: colors.accent,
  },
  dayNumber: {
    ...typography.body,
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  dayMark: {
    ...typography.body,
    fontSize: 11,
    color: colors.accent,
  },
  section: {
    gap: spacing.sm,
  },
  sectionLabel: {
    ...typography.labelCaps,
    paddingHorizontal: spacing.xs,
    letterSpacing: 1,
    color: colors.onSurfaceVariant,
  },
  totalRow: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  totalLabel: {
    ...typography.body,
    color: colors.onSurface,
  },
  totalValue: {
    ...typography.numericValue,
    fontSize: 18,
    color: colors.onSurface,
  },
});

import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { DailyDate } from "../../domain/daily/dailyDate";
import { useCountUp } from "../../hooks/useCountUp";
import { shortDate, streakDays } from "../../ui/dailyCopy";
import type { PraiseResult } from "../../ui/praise";
import type { Stars } from "../../ui/runGoal";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { RestoreOffer } from "../DailyCard/RestoreOffer";
import { PraiseOverlay } from "../PraiseOverlay";
import { PressableFeedback } from "../PressableFeedback";
import { ReactorBackground } from "../ReactorBackground";

export type DailyResultsViewProps = {
  date: DailyDate;
  practice: boolean;
  score: number;
  stars: Stars;
  /** Left out for a practice try. `restarted`: the streak began again today
   *  after an earlier one ended. */
  streak: { count: number; restarted: boolean } | null;
  piecesPlaced: number;
  pieceCount: number;
  linesCleared: number;
  bestCombo: number;
  offer: { count: number; endsToday: boolean } | null;
  restoreFailed: boolean;
  restorePending: boolean;
  /** The once-only reminder question is due. */
  askReminder: boolean;
  /** A streak milestone (7, 30, 100) reached by this try; celebrated once. */
  milestone: number | null;
  /** Every piece was placed in a Daily version where that earns the first
   *  star: the screen says so under the stars. */
  allPlacedStar: boolean;
  onRestore: () => void;
  onReminder: (yes: boolean) => void;
  onShare: () => void;
  onPractice: () => void;
  onHome: () => void;
  reducedMotion?: boolean;
};

function Row({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} testID={testID}>
        {value}
      </Text>
    </View>
  );
}

/** The Daily's end screen: the Details card the owner picked. Recording the
 *  try and every route action stay with the caller. */
export function DailyResultsView({
  date,
  practice,
  score,
  stars,
  streak,
  piecesPlaced,
  pieceCount,
  linesCleared,
  bestCombo,
  offer,
  restoreFailed,
  restorePending,
  askReminder,
  milestone,
  allPlacedStar,
  onRestore,
  onReminder,
  onShare,
  onPractice,
  onHome,
  reducedMotion = false,
}: DailyResultsViewProps) {
  const n = (value: number) => value.toLocaleString("en-US");
  const shownScore = useCountUp(score, { reducedMotion, startFrom: 0 });
  // Each milestone is celebrated once on this screen, also when the streak
  // reaches it after the screen opened.
  const [celebrated, setCelebrated] = useState<number | null>(null);
  const celebration: PraiseResult | null =
    milestone !== null && celebrated !== milestone
      ? {
          id: `streak:${date}:${milestone}`,
          sessionId: 0,
          turn: 0,
          tier: 4,
          text: `${milestone}-DAY STREAK!`,
          reason: "goal",
        }
      : null;
  const streakValue =
    streak === null
      ? null
      : streak.count === 1 && streak.restarted
        ? "New streak: 1"
        : streakDays(streak.count);

  return (
    <View style={styles.screen} testID="daily-results-screen">
      <ReactorBackground />
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.readout}>
            <Text style={styles.heading}>{practice ? "PRACTICE COMPLETE" : "DAILY COMPLETE"}</Text>
            <Text style={styles.date}>{shortDate(date)}</Text>
            <Text
              style={styles.score}
              accessibilityLabel={`Final score ${n(score)}`}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.35}
              testID="daily-results-score"
            >
              {n(shownScore)}
            </Text>
            <View
              style={styles.stars}
              accessible
              accessibilityLabel={stars === 0 ? "No stars" : `${stars} of 3 stars`}
              testID="daily-results-stars"
            >
              {[0, 1, 2].map((index) => (
                <Text
                  key={index}
                  allowFontScaling={false}
                  style={[styles.star, { color: index < stars ? colors.accent : colors.outline }]}
                >
                  {index < stars ? "★" : "☆"}
                </Text>
              ))}
            </View>
            {allPlacedStar ? (
              <Text style={styles.allPlaced} testID="daily-results-all-placed">
                {`All ${n(pieceCount)} placed`}
              </Text>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardLabel}>TODAY</Text>
            <View style={styles.cardDivider} />
            {streakValue !== null ? (
              <Row label="Streak" value={streakValue} testID="daily-results-streak" />
            ) : null}
            <Row
              label="Pieces placed"
              value={`${piecesPlaced} / ${pieceCount}`}
              testID="daily-results-pieces"
            />
            <Row label="Lines cleared" value={n(linesCleared)} testID="daily-results-lines" />
            <Row label="Best combo" value={`x${bestCombo}`} testID="daily-results-combo" />
          </View>

          {offer ? (
            <View style={styles.card}>
              <RestoreOffer
                offer={offer}
                restoreFailed={restoreFailed}
                disabled={restorePending}
                onRestore={onRestore}
                reducedMotion={reducedMotion}
              />
            </View>
          ) : askReminder ? (
            <View style={styles.card} testID="daily-reminder-ask">
              <Text style={styles.question}>Remind me tomorrow?</Text>
              <View style={styles.pair}>
                <PressableFeedback
                  onPress={() => onReminder(true)}
                  reducedMotion={reducedMotion}
                  style={[styles.button, styles.amber]}
                  accessibilityRole="button"
                  accessibilityLabel="Yes, remind me tomorrow"
                  testID="daily-reminder-yes"
                >
                  <Text style={[styles.buttonText, styles.onAmber]}>YES</Text>
                </PressableFeedback>
                <PressableFeedback
                  onPress={() => onReminder(false)}
                  reducedMotion={reducedMotion}
                  style={[styles.button, styles.outlined]}
                  accessibilityRole="button"
                  accessibilityLabel="No thanks"
                  testID="daily-reminder-no"
                >
                  <Text style={styles.buttonText}>NO THANKS</Text>
                </PressableFeedback>
              </View>
            </View>
          ) : null}

          {practice ? (
            <PressableFeedback
              onPress={onPractice}
              reducedMotion={reducedMotion}
              style={[styles.button, styles.alone, styles.amber, styles.main]}
              accessibilityRole="button"
              accessibilityLabel="Practice again"
              testID="daily-results-practice"
            >
              <Text style={[styles.buttonText, styles.onAmber]}>PRACTICE AGAIN</Text>
            </PressableFeedback>
          ) : (
            <View style={[styles.pair, styles.main]}>
              <PressableFeedback
                onPress={onShare}
                reducedMotion={reducedMotion}
                style={[styles.button, styles.amber]}
                accessibilityRole="button"
                accessibilityLabel="Share"
                testID="daily-share"
              >
                <Text style={[styles.buttonText, styles.onAmber]}>SHARE</Text>
              </PressableFeedback>
              <PressableFeedback
                onPress={onPractice}
                reducedMotion={reducedMotion}
                style={[styles.button, styles.outlined]}
                accessibilityRole="button"
                accessibilityLabel="Practice"
                testID="daily-results-practice"
              >
                <Text style={styles.buttonText}>PRACTICE</Text>
              </PressableFeedback>
            </View>
          )}

          <PressableFeedback
            onPress={onHome}
            reducedMotion={reducedMotion}
            style={styles.home}
            accessibilityRole="button"
            accessibilityLabel="Home"
            testID="daily-results-home"
          >
            <Text style={styles.homeText}>HOME</Text>
          </PressableFeedback>
        </ScrollView>
      </SafeAreaView>
      {celebration ? (
        <PraiseOverlay
          key={celebration.id}
          praise={celebration}
          reducedMotion={reducedMotion}
          onComplete={() => setCelebrated(milestone)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.appBackground },
  safe: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  readout: { alignItems: "center", paddingVertical: spacing.sm },
  heading: {
    ...typography.title,
    fontSize: 28,
    lineHeight: 34,
    color: colors.onSurfaceVariant,
    textAlign: "center",
  },
  date: { ...typography.labelCaps, color: colors.onSurfaceVariant, textTransform: "none" },
  score: { ...typography.scoreMobile, fontSize: 52, lineHeight: 58, textAlign: "center" },
  stars: { flexDirection: "row", columnGap: spacing.sm },
  star: { fontSize: 34, lineHeight: 40 },
  allPlaced: { ...typography.labelCaps, color: colors.accent, textTransform: "none" },
  card: {
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardLabel: { ...typography.labelCaps, letterSpacing: 1, color: colors.onSurfaceVariant },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.outlineVariant,
    marginBottom: spacing.xs,
  },
  statRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  statLabel: { ...typography.buttonText, color: colors.onSurface },
  statValue: { ...typography.numericValue, fontSize: 16, lineHeight: 20, color: colors.onSurface },
  question: { ...typography.buttonText, color: colors.onSurface, textAlign: "center" },
  pair: { flexDirection: "row", gap: spacing.sm },
  main: { marginTop: spacing.sm },
  button: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  /** Not in a row: keep the button's own height instead of filling the column. */
  alone: { flex: 0 },
  amber: { backgroundColor: colors.accent },
  outlined: { borderWidth: 1, borderColor: colors.outlineVariant },
  buttonText: { ...typography.buttonText, color: colors.onSurface, letterSpacing: 1 },
  onAmber: { color: colors.onAccent },
  home: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  homeText: { ...typography.labelCaps, color: colors.onSurfaceVariant },
});

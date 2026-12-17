import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { STAR_SCORES } from "../../config/balance";
import { useCountUp } from "../../hooks/useCountUp";
import { starsFor } from "../../ui/runGoal";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { PressableFeedback } from "../PressableFeedback";
import { ReactorBackground } from "../ReactorBackground";

export type RunStats = {
  score: number;
  bestCombo: number;
  linesCleared: number;
  piecesPlaced: number;
  piecesDefused: number;
  explosions: number;
  rubbleCleared: number;
};

type ResultsViewProps = {
  stats: RunStats;
  /** Player best score after this run is settled. */
  bestScore: number;
  /** The run began under the rules before V2, so it earns no stars. */
  classic?: boolean;
  onPlayAgain: () => void;
  onHome: () => void;
  /** Effective reduced-motion value for presentational press feedback. */
  reducedMotion?: boolean;
};

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

/** The nearest thing to beat next time, so the run ends on a reason to replay. */
function nextToBeat(score: number, best: number, classic: boolean): string {
  if (score > 0 && score >= best) {
    return "NEW BEST!";
  }
  const toBest = best > score ? best - score : Infinity;
  const star = classic ? undefined : STAR_SCORES.find((target) => score < target);
  const toStar = star === undefined ? Infinity : star - score;
  if (toBest === Infinity && toStar === Infinity) {
    return "";
  }
  const gap = Math.min(toBest, toStar).toLocaleString("en-US");
  if (toBest <= toStar) {
    return `${gap} to your best`;
  }
  return star === STAR_SCORES[0] ? `${gap} to your first star` : `${gap} to the next star`;
}

/** Canonical V1 end-of-run presentation. Settlement and route actions remain
 * owned by the caller; this view only presents them. */
export function ResultsView({
  stats,
  bestScore,
  classic = false,
  onPlayAgain,
  onHome,
  reducedMotion,
}: ResultsViewProps) {
  const n = (value: number) => value.toLocaleString("en-US");
  const shownScore = useCountUp(stats.score, { reducedMotion, startFrom: 0 });
  const stars = starsFor(stats.score);
  return (
    <View style={styles.screen} testID="results-screen">
      <ReactorBackground />
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.scoreReadout}>
            <Text style={styles.heading}>RUN COMPLETE</Text>
            <Text
              style={styles.score}
              accessibilityLabel={`Final score ${n(stats.score)}`}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.35}
              testID="results-score"
            >
              {n(shownScore)}
            </Text>
            {classic ? null : (
              <View
                style={styles.stars}
                accessible
                accessibilityLabel={stars === 0 ? "No stars" : `${stars} of 3 stars`}
                testID="results-stars"
              >
                {STAR_SCORES.map((target, index) => (
                  <Text
                    key={target}
                    allowFontScaling={false}
                    style={[styles.star, { color: index < stars ? colors.accent : colors.outline }]}
                  >
                    {index < stars ? "★" : "☆"}
                  </Text>
                ))}
              </View>
            )}
            <Text
              style={styles.next}
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
              testID="results-next"
            >
              {nextToBeat(stats.score, bestScore, classic)}
            </Text>
            <Text style={styles.best} numberOfLines={1} testID="results-best">
              BEST: {n(bestScore)}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardLabel}>YOUR RUN</Text>
            <View style={styles.cardDivider} />
            <StatRow label="Best Combo" value={`x${stats.bestCombo}`} />
            <StatRow label="Lines Cleared" value={n(stats.linesCleared)} />
            <StatRow label="Pieces Placed" value={n(stats.piecesPlaced)} />
            <StatRow label="Pieces Defused" value={n(stats.piecesDefused)} />
            <StatRow label="Explosions" value={n(stats.explosions)} />
            <StatRow label="Rubble Cleared" value={n(stats.rubbleCleared)} />
          </View>

          <PressableFeedback
            onPress={onPlayAgain}
            reducedMotion={reducedMotion}
            style={styles.playAgain}
            accessibilityRole="button"
            accessibilityLabel="Play again"
            testID="play-again-button"
          >
            <Text style={styles.playAgainText}>PLAY AGAIN</Text>
            <Text style={styles.playAgainArrow}>↻</Text>
          </PressableFeedback>
          <PressableFeedback
            onPress={onHome}
            reducedMotion={reducedMotion}
            style={styles.home}
            accessibilityRole="button"
            accessibilityLabel="Home"
            testID="results-home-button"
          >
            <Text style={styles.homeText}>HOME</Text>
          </PressableFeedback>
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
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.md,
  },
  scoreReadout: {
    position: "relative",
    alignItems: "center",
    paddingVertical: spacing.md,
  },
  heading: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
    textAlign: "center",
    letterSpacing: 2.4,
  },
  score: {
    ...typography.scoreMobile,
    fontSize: 48,
    lineHeight: 54,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
  },
  stars: {
    flexDirection: "row",
    columnGap: spacing.sm,
  },
  star: {
    fontSize: 34,
    lineHeight: 40,
  },
  next: {
    ...typography.body,
    fontWeight: "700",
    color: colors.onSurface,
    textAlign: "center",
    marginBottom: spacing.xs,
  },
  best: {
    ...typography.labelCaps,
    fontVariant: ["tabular-nums"],
    color: colors.onSurfaceVariant,
    textAlign: "center",
  },
  card: {
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardLabel: {
    ...typography.labelCaps,
    letterSpacing: 1,
    color: colors.onSurfaceVariant,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.outlineVariant,
    marginBottom: spacing.xs,
  },
  statRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statLabel: {
    ...typography.buttonText,
    color: colors.onSurface,
  },
  statValue: {
    ...typography.numericValue,
    fontSize: 15,
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
    color: colors.onSurface,
  },
  playAgain: {
    marginTop: spacing.lg,
    minHeight: 56,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  playAgainText: {
    ...typography.buttonText,
    color: colors.onAccent,
    letterSpacing: 1.2,
  },
  playAgainArrow: {
    ...typography.numericValue,
    color: colors.onAccent,
  },
  home: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  homeText: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
  },
});

import { Animated, StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing, typography } from "../../ui/theme";
import { useAppearAnimation } from "../../hooks/useAppearAnimation";
import { PressableFeedback } from "../PressableFeedback";

type GameOverOverlayProps = {
  score: number;
  best?: number;
  /** Abandon the run and open the results screen. */
  onEndRun: () => void;
  /** A Daily names how it ended; a scored try's only way on is its results. */
  daily?: { title: string; resultsOnly: boolean };
  /** Effective reduced-motion for the appear transition + press feedback. */
  reducedMotion?: boolean;
};

/** Canonical V1 game-over panel. A finalized run has one exit to Results;
 *  rewarded Revive is intentionally absent from production scope. */
export function GameOverOverlay({
  score,
  best,
  onEndRun,
  daily,
  reducedMotion = false,
}: GameOverOverlayProps) {
  const title = daily?.title ?? "RUN OVER";
  const resultsOnly = daily?.resultsOnly === true;
  const appear = useAppearAnimation(reducedMotion);
  return (
    <View
      style={styles.scrim}
      testID="game-over-overlay"
      accessibilityLabel={`${daily ? title : "Run over"}. Final score ${score.toLocaleString("en-US")}`}
      accessible
    >
      <Animated.View key={appear.key} style={[styles.panel, appear.style]}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.score}>{score.toLocaleString("en-US")}</Text>
        {best !== undefined ? (
          <Text style={styles.best} testID="game-over-best">
            BEST: {best.toLocaleString("en-US")}
          </Text>
        ) : null}

        <PressableFeedback
          onPress={onEndRun}
          reducedMotion={reducedMotion}
          style={styles.endRun}
          accessibilityRole="button"
          accessibilityLabel={resultsOnly ? "See results" : "End run and see results"}
          testID={resultsOnly ? "daily-results-button" : "end-run-button"}
        >
          <Text style={styles.endRunText}>{resultsOnly ? "SEE RESULTS" : "END RUN"}</Text>
        </PressableFeedback>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.title,
    fontSize: 24,
    lineHeight: 30,
    textAlign: "center",
  },
  scrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.scrim,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  panel: {
    minWidth: 280,
    maxWidth: "88%",
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.xs,
  },
  score: {
    ...typography.scoreMobile,
    marginTop: spacing.xs,
  },
  best: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
    marginBottom: spacing.sm,
  },
  endRun: {
    marginTop: spacing.lg,
    minHeight: 52,
    alignSelf: "stretch",
    paddingHorizontal: spacing.xl,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  endRunText: {
    ...typography.buttonText,
    color: colors.onAccent,
  },
});

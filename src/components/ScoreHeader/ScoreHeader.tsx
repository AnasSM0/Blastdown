import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import { spacing, typography } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";
import { glowFor } from "../../ui/themes";
import { useCountUp } from "../../hooks/useCountUp";
import type { RunGoal } from "../../ui/runGoal";
import { ComboIndicator } from "../ComboIndicator";
import { GoalRow } from "../GoalRow";
import { PressableFeedback } from "../PressableFeedback";
import { motionKey } from "../../ui/motionKey";
import type { ScoreImpact, ScoreImpactLevel } from "../../ui/scoreImpact";

type ScoreHeaderProps = {
  score: number;
  best: number;
  combo: number;
  comboMovesLeft: number;
  impact?: ScoreImpact | null;
  /** The run's current target. Omitted in isolated renders. */
  goal?: RunGoal;
  /** The run began under the rules before V2, so it has no stars. */
  classic?: boolean;
  onPause: () => void;
  /** Effective reduced-motion, for the pause control's press feedback, the
   *  score bump, and the combo emphasis. */
  reducedMotion?: boolean;
};

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

/** Cap runaway OS text scaling so the three HUD columns can't collide at large
 *  accessibility sizes. The digits still scale — they just stop before overlap.
 *  The current score keeps a tighter cap (it is the widest element) and also
 *  shrinks to fit its column as a final guard. */
const SCORE_MAX_SCALE = 1.4;
const LABEL_MAX_SCALE = 1.6;

/** A short magnitude-aware impulse for a meaningful committed outcome. It is
 * never inferred from score alone: ordinary placement and explosion changes
 * have no impact contract, and therefore receive no celebratory motion. */
type ScoreMotion = { scaleTo: number; lift: number; inMs: number };

const SCORE_MOTION: Record<ScoreImpactLevel, ScoreMotion> = {
  1: { scaleTo: 1.12, lift: -2, inMs: 90 },
  2: { scaleTo: 1.21, lift: -4, inMs: 105 },
  3: { scaleTo: 1.3, lift: -7, inMs: 120 },
};

export function scoreMotionForImpact(level: ScoreImpactLevel): ScoreMotion {
  return SCORE_MOTION[level];
}

export function ScoreHeader({
  score,
  best,
  combo,
  comboMovesLeft,
  impact,
  goal,
  classic = false,
  onPause,
  reducedMotion,
}: ScoreHeaderProps) {
  const theme = useTheme();
  const shownScore = useCountUp(score, { reducedMotion });
  const [slam] = useState(() => new Animated.Value(1));
  const [lift] = useState(() => new Animated.Value(0));
  const previousScore = useRef(score);

  useEffect(() => {
    const rose = score > previousScore.current;
    previousScore.current = score;
    slam.stopAnimation();
    lift.stopAnimation();
    slam.setValue(1);
    lift.setValue(0);
    if (!rose || reducedMotion || !impact) {
      return;
    }
    const motion = scoreMotionForImpact(impact.level);
    const animation = Animated.parallel([
      Animated.sequence([
        Animated.timing(slam, {
          toValue: motion.scaleTo,
          duration: motion.inMs,
          useNativeDriver: true,
        }),
        Animated.spring(slam, {
          toValue: 1,
          damping: 12,
          stiffness: 210,
          mass: 0.7,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(lift, {
          toValue: motion.lift,
          duration: motion.inMs,
          useNativeDriver: true,
        }),
        Animated.spring(lift, {
          toValue: 0,
          damping: 14,
          stiffness: 220,
          mass: 0.7,
          useNativeDriver: true,
        }),
      ]),
    ]);
    animation.start();
    return () => animation.stop();
  }, [impact, lift, reducedMotion, score, slam]);

  return (
    <View style={styles.row} testID="score-header">
      <View
        pointerEvents="none"
        style={[styles.topRail, { backgroundColor: theme.outlineVariant }]}
        testID="hud-top-rail"
      />
      <View style={styles.side}>
        <Text
          style={[styles.sideLabel, { color: theme.onSurfaceVariant }]}
          numberOfLines={1}
          maxFontSizeMultiplier={LABEL_MAX_SCALE}
        >
          BEST
        </Text>
        <Text
          style={[styles.bestValue, { color: theme.onSurfaceVariant }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={LABEL_MAX_SCALE}
          accessibilityLabel={`Best score ${formatNumber(best)}`}
          testID="best-value"
        >
          {formatNumber(best)}
        </Text>
        {/* A fixed slot: a combo starting or ending must never move the board. */}
        <View style={styles.comboSlot} testID="combo-slot">
          <ComboIndicator combo={combo} movesLeft={comboMovesLeft} reducedMotion={reducedMotion} />
        </View>
      </View>

      <View style={styles.center} testID="hud-score-cluster">
        <Animated.Text
          key={motionKey(reducedMotion)}
          style={[
            typography.scoreMobile,
            styles.scoreValue,
            { color: theme.score },
            glowFor(theme, theme.score, "low"),
            // The glow carries Android elevation, so no identity transform is
            // bound here under reduced motion.
            reducedMotion ? null : { transform: [{ translateY: lift }, { scale: slam }] },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={SCORE_MAX_SCALE}
          accessibilityLabel={`Score ${formatNumber(score)}`}
          accessibilityHint={impact ? `Increased by ${formatNumber(impact.delta)}` : undefined}
          testID="score-value"
        >
          {formatNumber(shownScore)}
        </Animated.Text>
        {goal ? (
          <GoalRow goal={goal} score={shownScore} classic={classic} reducedMotion={reducedMotion} />
        ) : null}
      </View>

      <View style={[styles.side, styles.sideRight]}>
        <PressableFeedback
          onPress={onPause}
          reducedMotion={reducedMotion}
          style={[
            styles.pauseButton,
            { borderColor: theme.outlineVariant, backgroundColor: `${theme.surfaceBg}D9` },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Pause"
          accessibilityHint="Pauses the current run and opens the pause menu"
          testID="pause-button"
          hitSlop={4}
        >
          <View style={[styles.pauseBar, { backgroundColor: theme.onSurfaceVariant }]} />
          <View style={[styles.pauseBar, { backgroundColor: theme.onSurfaceVariant }]} />
          <View style={[styles.pauseAccent, { backgroundColor: theme.accent }]} />
        </PressableFeedback>
      </View>
      <View
        pointerEvents="none"
        style={[styles.baseline, { backgroundColor: theme.outlineVariant }]}
        testID="hud-baseline"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.screenPadding,
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.sm,
    minHeight: 82,
  },
  topRail: {
    position: "absolute",
    top: spacing.xs,
    left: spacing.screenPadding,
    width: 34,
    height: StyleSheet.hairlineWidth,
    opacity: 0.8,
  },
  baseline: {
    position: "absolute",
    left: spacing.screenPadding,
    right: spacing.screenPadding,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    opacity: 0.7,
  },
  side: {
    // Fixed, non-shrinking side columns keep the centered score truly centered
    // and give it a stable amount of room to shrink into at large text scales.
    // Wide enough for a realistic multi-digit best; the value also shrinks to
    // fit rather than truncating.
    width: 72,
    flexShrink: 0,
    justifyContent: "center",
  },
  sideLabel: {
    ...typography.labelCaps,
    fontSize: 9,
    lineHeight: 12,
    letterSpacing: 1.8,
  },
  bestValue: {
    ...typography.numericValue,
    fontSize: 16,
    lineHeight: 22,
    fontVariant: ["tabular-nums"],
  },
  sideRight: {
    alignItems: "flex-end",
  },
  center: {
    // The score column takes the remaining width and can shrink (minWidth: 0)
    // so `adjustsFontSizeToFit` has room to work instead of overflowing.
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  comboSlot: {
    height: 24,
    justifyContent: "center",
    alignItems: "flex-start",
  },
  scoreValue: {
    fontSize: 38,
    lineHeight: 41,
    fontVariant: ["tabular-nums"],
  },
  pauseButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  pauseBar: {
    width: 4,
    height: 16,
    borderRadius: 2,
  },
  pauseAccent: {
    position: "absolute",
    bottom: 5,
    width: 12,
    height: 1,
    opacity: 0.8,
  },
});

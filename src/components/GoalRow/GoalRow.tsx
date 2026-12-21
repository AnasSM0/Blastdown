import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import { STAR_SCORES } from "../../config/balance";
import { motionKey } from "../../ui/motionKey";
import type { RunGoal } from "../../ui/runGoal";
import { radius, spacing, typography } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";

type GoalRowProps = {
  goal: RunGoal;
  /** The score on screen, so the bar fills together with the number. */
  score: number;
  /** A run from the old rules has no stars to earn. */
  classic?: boolean;
  reducedMotion?: boolean;
  /** An earned star is still flying to its slot for this long. */
  holdMs?: number;
  /** Shown in place of the next target, as a Daily shows its pieces left. */
  targetLabel?: string;
  /** Read out after the stars in place of the next target. */
  spokenTarget?: string;
};

/** Keeps the last target on screen until the star has landed. */
function useHeldGoal(goal: RunGoal, holdMs: number): RunGoal {
  const [shown, setShown] = useState(goal);
  const same = shown.target === goal.target && shown.stars === goal.stars;
  const next = useRef(goal);
  useEffect(() => {
    next.current = goal;
  });
  useEffect(() => {
    if (same || holdMs <= 0) {
      return;
    }
    const timer = setTimeout(() => setShown(next.current), holdMs);
    return () => clearTimeout(timer);
  }, [holdMs, same]);
  if (!same && holdMs <= 0) {
    setShown(goal);
  }
  return holdMs > 0 ? shown : goal;
}

const ROW_HEIGHT = 20;
const MAX_SCALE = 1.2;

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function starCount(stars: number): string {
  return `${stars} ${stars === 1 ? "star" : "stars"}`;
}

function spokenGoal(goal: RunGoal, spokenTarget?: string): string {
  const held = goal.stars > 0 ? `${starCount(goal.stars)}. ` : "";
  if (spokenTarget !== undefined) {
    return `${goal.stars > 0 ? held : "No stars yet. "}${spokenTarget}`;
  }
  if (goal.kind === "star") {
    return goal.stars === 0
      ? `No stars yet. First star at ${formatNumber(goal.target)}`
      : `${held}Next star at ${formatNumber(goal.target)}`;
  }
  return goal.kind === "best"
    ? `${held}Best score ${formatNumber(goal.target)} is next`
    : `${held}New best score`;
}

/** The next thing to reach in this run: three stars, then the best score. */
export function GoalRow({
  goal: current,
  score,
  classic = false,
  reducedMotion = false,
  holdMs = 0,
  targetLabel,
  spokenTarget,
}: GoalRowProps) {
  const theme = useTheme();
  const goal = useHeldGoal(current, holdMs);
  const [pop] = useState(() => new Animated.Value(1));
  const previousStars = useRef(goal.stars);

  useEffect(() => {
    const earned = goal.stars > previousStars.current;
    previousStars.current = goal.stars;
    if (!earned || reducedMotion) {
      return;
    }
    const animation = Animated.sequence([
      Animated.timing(pop, { toValue: 1.7, duration: 130, useNativeDriver: true }),
      Animated.spring(pop, { toValue: 1, damping: 9, stiffness: 190, useNativeDriver: true }),
    ]);
    animation.start();
    return () => {
      animation.stop();
      pop.setValue(1);
    };
  }, [goal.stars, pop, reducedMotion]);

  const span = goal.target - goal.from;
  const filled = span > 0 ? Math.min(1, Math.max(0, (score - goal.from) / span)) : 1;

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={spokenGoal(current, spokenTarget)}
      testID="goal-row"
      pointerEvents="none"
    >
      {classic ? null : (
        <View style={styles.stars}>
          {STAR_SCORES.map((target, index) => {
            const on = index < goal.stars;
            return (
              <Animated.Text
                key={`${target}-${motionKey(reducedMotion)}`}
                nativeID={`candy-star${index}`}
                allowFontScaling={false}
                style={[
                  styles.star,
                  { color: on ? theme.accent : theme.outline },
                  index === goal.stars - 1 && !reducedMotion
                    ? { transform: [{ scale: pop }] }
                    : null,
                ]}
                testID={on ? "goal-star-on" : "goal-star-off"}
              >
                {on ? "★" : "☆"}
              </Animated.Text>
            );
          })}
        </View>
      )}
      <View style={[styles.track, { backgroundColor: theme.track }]} testID="goal-track">
        <View
          style={[
            styles.fill,
            { backgroundColor: theme.accent, width: `${Math.round(filled * 100)}%` },
          ]}
          testID="goal-fill"
        />
      </View>
      <Text
        style={[styles.target, { color: theme.onSurfaceVariant }]}
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_SCALE}
        testID="goal-target"
      >
        {targetLabel ??
          (goal.kind === "star"
            ? formatNumber(goal.target)
            : goal.kind === "best"
              ? "BEST"
              : "NEW BEST")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: ROW_HEIGHT,
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    columnGap: spacing.sm - 2,
  },
  stars: {
    flexDirection: "row",
    columnGap: 1,
  },
  star: {
    fontSize: 14,
    lineHeight: 18,
  },
  track: {
    flex: 1,
    minWidth: 24,
    height: 5,
    borderRadius: radius.pill,
  },
  fill: {
    height: 5,
    borderRadius: radius.pill,
  },
  target: {
    ...typography.numericValue,
    fontSize: 11,
    lineHeight: 15,
  },
});

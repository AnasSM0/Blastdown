import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useReducedMotion } from "../../hooks/useReducedMotion";
import { motionKey } from "../../ui/motionKey";
import { panelStanding } from "../../ui/runStanding";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { PressableFeedback } from "../PressableFeedback";

type RunEndPanelProps = {
  score: number;
  /** The best this run was played against, before it was saved. */
  previousBest: number;
  /** Each returns false when it did not act (the screen was not free to
   *  leave after all): the panel then stays open to a later tap. */
  onPlayAgain: () => boolean | void;
  onResults: () => boolean | void;
  /** While something else owns the screen (a reward in flight), the buttons
   *  do nothing and stay usable afterwards. */
  disabled?: boolean;
  /** For PLAY AGAIN and "see results" alone, in place of `disabled`: while
   *  CONTINUE only waits for its advertisement, leaving gives it up (retest
   *  leftover R2). Defaults to `disabled`. */
  exitsDisabled?: boolean;
  reducedMotion?: boolean;
  /** The run's one continue (stage 4a). Absent when the run has none left.
   *  `noAd`: no advertisement could be shown; the button then offers to try
   *  again (device playtest item D1). `pending`: its advertisement is on the
   *  way; the button says so. */
  continueOffer?: { noAd: boolean; pending?: boolean; onContinue: () => void };
};

/** The words on the continue, exactly as the owner approved them. */
export const CONTINUE_LINE = "Watch an ad to blast open space";
/** While the continue's advertisement is on the way (device playtest item D1). */
export const CONTINUE_LOADING_LINE = "Getting the ad ready…";
/** When none came in time; the button then tries again (item D1). */
export const CONTINUE_NO_AD_LINE = "No ad is ready.";

/** How far below its place the panel starts, and how long it takes to rise. */
const RISE_FROM = 220;
const RISE_MS = 260;
/** The dim over the board above the panel: light, so the lost board is seen. */
const BOARD_DIM = "rgba(12, 16, 56, 0.35)";

/** The end of a normal run: the board stays in view under a light dim and this
 *  panel rises over the lower part of the screen, with the score, where it
 *  stands, and one tap to play again. Either button acts once. */
export function RunEndPanel({
  score,
  previousBest,
  onPlayAgain,
  onResults,
  disabled = false,
  exitsDisabled = disabled,
  reducedMotion,
  continueOffer,
}: RunEndPanelProps) {
  const osReducedMotion = useReducedMotion();
  // The panel sits at the very bottom, under any parent padding, so it keeps
  // clear of the phone's navigation bar itself. No provider (tests): none.
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const reduced = reducedMotion ?? osReducedMotion;
  const [rise] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) {
      rise.setValue(1);
      return;
    }
    const animation = Animated.timing(rise, {
      toValue: 1,
      duration: RISE_MS,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, rise]);

  // One way on: once either button has acted, neither acts again.
  const chosenRef = useRef(false);
  const choose = useCallback(
    (action: () => boolean | void) => () => {
      if (exitsDisabled || chosenRef.current) {
        return;
      }
      chosenRef.current = true;
      if (action() === false) chosenRef.current = false;
    },
    [exitsDisabled],
  );
  // The continue is not one way on: an advertisement closed early comes back
  // to this same panel, with every button still there.
  const onContinue = continueOffer?.onContinue;
  const handleContinue = useCallback(() => {
    if (disabled || chosenRef.current || !onContinue) {
      return;
    }
    onContinue();
  }, [disabled, onContinue]);

  const standing = panelStanding(score, previousBest);
  const scoreText = score.toLocaleString("en-US");
  const sheetMotion = reduced
    ? null
    : {
        opacity: rise,
        transform: [
          { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [RISE_FROM, 0] }) },
        ],
      };

  return (
    <View style={styles.layer} testID="run-end-panel">
      <View pointerEvents="none" style={styles.dim} />
      <Animated.View
        key={motionKey(reduced)}
        style={[styles.sheet, { paddingBottom: spacing.xl + bottomInset }, sheetMotion]}
        accessible={false}
        testID="run-end-sheet"
      >
        <Text
          style={styles.title}
          accessibilityRole="header"
          accessibilityLabel={`No space left. Final score ${scoreText}`}
        >
          NO SPACE LEFT
        </Text>
        <Text style={styles.score}>{scoreText}</Text>
        <Text style={styles.standing} testID="run-end-standing">
          {standing}
        </Text>
        {continueOffer?.noAd && !continueOffer.pending ? (
          <PressableFeedback
            onPress={handleContinue}
            reducedMotion={reduced}
            style={styles.continue}
            accessibilityRole="button"
            accessibilityLabel={`Try again. ${CONTINUE_NO_AD_LINE}`}
            // `busy` is always named: Android keeps a spoken "busy" that a
            // later state leaves out, and this button reuses CONTINUE's view
            // (retest leftover R5).
            accessibilityState={{ disabled, busy: false }}
            testID="run-end-try-again"
          >
            <Text style={styles.continueText}>TRY AGAIN</Text>
            <Text style={styles.continueLine} testID="run-end-no-ad">
              {CONTINUE_NO_AD_LINE}
            </Text>
          </PressableFeedback>
        ) : continueOffer ? (
          <PressableFeedback
            onPress={handleContinue}
            reducedMotion={reduced}
            style={continueOffer.pending ? [styles.continue, styles.continueBusy] : styles.continue}
            accessibilityRole="button"
            accessibilityLabel={
              continueOffer.pending
                ? `Continue. ${CONTINUE_LOADING_LINE}`
                : `Continue. ${CONTINUE_LINE}`
            }
            accessibilityState={{ disabled, busy: continueOffer.pending === true }}
            testID="run-end-continue"
          >
            <Text style={styles.continueText}>CONTINUE</Text>
            {continueOffer.pending ? (
              <Text style={styles.continueLine} testID="run-end-continue-loading">
                {CONTINUE_LOADING_LINE}
              </Text>
            ) : (
              <Text style={styles.continueLine}>{CONTINUE_LINE}</Text>
            )}
          </PressableFeedback>
        ) : null}
        <PressableFeedback
          onPress={choose(onPlayAgain)}
          reducedMotion={reduced}
          style={styles.playAgain}
          accessibilityRole="button"
          accessibilityLabel="Play again"
          accessibilityState={{ disabled: exitsDisabled }}
          testID="run-end-play-again"
        >
          <Text style={styles.playAgainText}>PLAY AGAIN</Text>
        </PressableFeedback>
        <PressableFeedback
          onPress={choose(onResults)}
          reducedMotion={reduced}
          style={styles.results}
          accessibilityRole="button"
          accessibilityLabel="See results"
          accessibilityState={{ disabled: exitsDisabled }}
          testID="run-end-results"
        >
          <Text style={styles.resultsText}>see results</Text>
        </PressableFeedback>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "flex-end",
    zIndex: 10,
  },
  dim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: BOARD_DIM,
  },
  sheet: {
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    alignItems: "center",
    gap: spacing.xs,
  },
  title: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
    letterSpacing: 2,
  },
  score: {
    ...typography.scoreMobile,
  },
  standing: {
    ...typography.labelCaps,
    color: colors.accent,
    textTransform: "none",
    minHeight: 18,
  },
  continue: {
    marginTop: spacing.md,
    minHeight: 60,
    alignSelf: "stretch",
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  continueBusy: {
    opacity: 0.6,
  },
  continueText: {
    ...typography.buttonText,
    color: colors.accent,
  },
  continueLine: {
    ...typography.body,
    color: colors.onSurfaceVariant,
  },
  playAgain: {
    marginTop: spacing.md,
    minHeight: 52,
    alignSelf: "stretch",
    paddingHorizontal: spacing.xl,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  playAgainText: {
    ...typography.buttonText,
    color: colors.onAccent,
  },
  results: {
    minHeight: 44,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
  },
  resultsText: {
    ...typography.body,
    color: colors.onSurfaceVariant,
    textDecorationLine: "underline",
  },
});

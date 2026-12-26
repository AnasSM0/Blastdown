import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { STAR_SCORES } from "../../config/balance";
import { starsFor } from "../../ui/runGoal";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";
import { PressableFeedback } from "../PressableFeedback";
import { ReactorBackground } from "../ReactorBackground";
import { HomeBlocks } from "./HomeBlocks";

type HomeScreenViewProps = {
  bestScore: number;
  /** Best score from the rules before V2. Hidden when there is none. */
  classicBestScore?: number;
  /** New-run/resume decisions are disabled until active-run hydration settles. */
  actionsEnabled?: boolean;
  /** Show the Continue button only when an in-memory run is resumable. */
  canContinue: boolean;
  onPlay: () => void;
  onContinue: () => void;
  onSettings: () => void;
  onHowToPlay: () => void;
  /** Opens My Progress. */
  onProgress: () => void;
  onPrivacy: () => void;
  /** Effective reduced-motion (OS + persisted override), threaded from the route
   *  so the buttons' press feedback honors the in-app Settings toggle. Read from
   *  the saved settings when omitted (isolated renders). */
  reducedMotion?: boolean;
  /** The Daily card, shown between the best score and the buttons. */
  dailyCard?: ReactNode;
  /** The Daily card holds the amber button, so the main button is outlined. */
  primaryOutlined?: boolean;
};

/** Below this screen height the block art shrinks so every button still fits. */
const COMPACT_HEIGHT = 700;

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

/** Home in the Gloss look (docs/STYLE_GUIDE.md). Presentational only — no
 *  gameplay or navigation logic lives here. */
export function HomeScreenView({
  bestScore,
  classicBestScore = 0,
  actionsEnabled = true,
  canContinue,
  onPlay,
  onContinue,
  onSettings,
  onHowToPlay,
  onProgress,
  onPrivacy,
  reducedMotion,
  dailyCard,
  primaryOutlined = false,
}: HomeScreenViewProps) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const stars = starsFor(bestScore);
  const primaryLabel = canContinue ? "CONTINUE" : "PLAY";
  const primaryDetail = canContinue ? "PICK UP WHERE YOU LEFT OFF" : "NEW GAME";
  const compact = height < COMPACT_HEIGHT;
  // With the Daily card, the picture and title shrink to about two thirds so
  // Home never scrolls; on a short screen the picture goes first.
  const blockSize = dailyCard ? (compact ? 0 : 34) : compact ? 34 : 50;
  // Then the best-score stars (look spec).
  const showStars = !(dailyCard && compact);
  const primaryText = primaryOutlined ? theme.onSurface : theme.onAccent;

  return (
    <View style={styles.screen} testID="home-screen">
      <ReactorBackground />
      <SafeAreaView
        style={styles.safe}
        edges={["top", "bottom", "left", "right"]}
        testID="home-safe-area"
      >
        {/* Home fits the screen and does not move. Only when it still cannot
            fit (a short screen with large text and the restore offer open) does
            it scroll, so that every button stays whole and reachable. */}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          bounces={false}
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
          testID="home-scroll"
        >
          <View style={styles.topRow}>
            <PressableFeedback
              reducedMotion={reducedMotion}
              pressStyle="scale"
              style={[
                styles.iconButton,
                { borderColor: theme.outlineVariant, backgroundColor: theme.surfaceBg },
              ]}
              onPress={onSettings}
              accessibilityRole="button"
              accessibilityLabel="Settings"
              testID="settings-button"
            >
              <Text style={[styles.iconGlyph, { color: theme.onSurfaceVariant }]}>⚙</Text>
            </PressableFeedback>
          </View>

          <View style={styles.hero}>
            {blockSize > 0 ? <HomeBlocks size={blockSize} /> : null}
            <Text
              style={[styles.logo, dailyCard ? styles.logoSmall : null, { color: theme.onSurface }]}
            >
              BlastDown
            </Text>

            <View
              style={styles.scoreReadout}
              accessibilityLabel={[
                `Best score ${formatNumber(bestScore)}`,
                stars > 0 ? `${stars} of 3 stars` : null,
                classicBestScore > 0 ? `Classic best ${formatNumber(classicBestScore)}` : null,
              ]
                .filter(Boolean)
                .join(". ")}
              accessible
              testID="home-score-readout"
            >
              <Text style={[styles.bestLabel, { color: theme.onSurfaceVariant }]}>BEST SCORE</Text>
              <Text
                style={[styles.bestValue, { color: theme.onSurface }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.4}
                testID="best-score"
              >
                {formatNumber(bestScore)}
              </Text>
              {showStars ? (
                <View style={styles.stars} testID="home-stars">
                  {STAR_SCORES.map((target, index) => (
                    <Text
                      key={target}
                      allowFontScaling={false}
                      style={[styles.star, { color: index < stars ? theme.accent : theme.outline }]}
                    >
                      {index < stars ? "★" : "☆"}
                    </Text>
                  ))}
                </View>
              ) : null}
              {classicBestScore > 0 ? (
                <Text
                  style={[styles.bestLabel, { color: theme.outline }]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.4}
                  testID="classic-best"
                >
                  {`CLASSIC BEST ${formatNumber(classicBestScore)}`}
                </Text>
              ) : null}
            </View>

            {dailyCard}

            <View
              style={[styles.primaryShell, primaryOutlined ? styles.primaryShellShort : null]}
              testID="home-primary-action"
            >
              <PressableFeedback
                reducedMotion={reducedMotion}
                pressStyle="scale"
                style={[
                  styles.primaryButton,
                  primaryOutlined
                    ? [
                        styles.primaryOutlined,
                        { borderColor: theme.outlineVariant, backgroundColor: theme.surfaceBg },
                      ]
                    : { backgroundColor: theme.accent },
                ]}
                onPress={canContinue ? onContinue : onPlay}
                disabled={!actionsEnabled}
                accessibilityRole="button"
                accessibilityLabel={canContinue ? "Continue your current game" : "Play a new game"}
                accessibilityState={{ disabled: !actionsEnabled }}
                testID={canContinue ? "continue-button" : "play-button"}
              >
                <Text style={[styles.playText, { color: primaryText }]}>{primaryLabel}</Text>
                <Text
                  style={[styles.playDetail, { color: primaryText }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {primaryDetail}
                </Text>
              </PressableFeedback>
            </View>

            {canContinue ? (
              <PressableFeedback
                reducedMotion={reducedMotion}
                style={[
                  styles.newGameButton,
                  { borderColor: theme.outlineVariant, backgroundColor: theme.surfaceBg },
                ]}
                onPress={onPlay}
                disabled={!actionsEnabled}
                accessibilityRole="button"
                accessibilityLabel="Start a new game"
                accessibilityState={{ disabled: !actionsEnabled }}
                testID="play-button"
              >
                <Text style={[styles.newGameText, { color: theme.onSurface }]}>NEW GAME</Text>
              </PressableFeedback>
            ) : null}
          </View>

          <View style={styles.footer} testID="home-footer">
            <PressableFeedback
              reducedMotion={reducedMotion}
              style={styles.howToButton}
              onPress={onHowToPlay}
              accessibilityRole="button"
              accessibilityLabel="How to play"
              testID="how-to-play-button"
            >
              <Text style={[styles.menuLabel, { color: theme.onSurfaceVariant }]}>HOW TO PLAY</Text>
            </PressableFeedback>
            <PressableFeedback
              reducedMotion={reducedMotion}
              style={styles.howToButton}
              onPress={onProgress}
              accessibilityRole="button"
              accessibilityLabel="My progress"
              testID="home-progress"
            >
              <Text style={[styles.menuLabel, { color: theme.onSurfaceVariant }]}>PROGRESS</Text>
            </PressableFeedback>
            <PressableFeedback
              reducedMotion={reducedMotion}
              style={styles.privacyHit}
              onPress={onPrivacy}
              accessibilityRole="link"
              accessibilityLabel="Privacy policy"
              testID="privacy-link"
            >
              <Text style={[styles.privacy, { color: theme.outline }]}>Privacy Policy</Text>
            </PressableFeedback>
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
    paddingHorizontal: spacing.screenPadding,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "space-between",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingTop: spacing.sm,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceBg,
    alignItems: "center",
    justifyContent: "center",
  },
  iconGlyph: {
    fontSize: 20,
    color: colors.onSurfaceVariant,
  },
  hero: {
    alignItems: "center",
    width: "100%",
    gap: spacing.lg,
  },
  logo: {
    ...typography.title,
    fontSize: 44,
    lineHeight: 50,
    textAlign: "center",
  },
  logoSmall: {
    fontSize: 30,
    lineHeight: 34,
  },
  scoreReadout: {
    minWidth: 152,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  bestLabel: {
    ...typography.labelCaps,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1,
  },
  bestValue: {
    ...typography.numericValue,
    fontSize: 32,
    lineHeight: 38,
  },
  stars: {
    flexDirection: "row",
    columnGap: spacing.xs,
  },
  star: {
    fontSize: 24,
    lineHeight: 30,
  },
  primaryShell: {
    width: "100%",
    maxWidth: 340,
    minHeight: 68,
  },
  primaryShellShort: {
    minHeight: 56,
  },
  primaryOutlined: {
    minHeight: 56,
    borderWidth: 1,
  },
  primaryButton: {
    width: "100%",
    minHeight: 68,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  playText: {
    ...typography.buttonText,
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: 1,
  },
  playDetail: {
    ...typography.labelCaps,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
  },
  newGameButton: {
    width: "100%",
    maxWidth: 340,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  newGameText: {
    ...typography.buttonText,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: 1,
  },
  footer: {
    width: "100%",
    alignItems: "center",
    paddingBottom: spacing.xs,
  },
  howToButton: {
    minWidth: 160,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  menuLabel: {
    ...typography.labelCaps,
  },
  privacyHit: {
    minHeight: 44,
    minWidth: 120,
    alignItems: "center",
    justifyContent: "center",
  },
  privacy: {
    ...typography.labelCaps,
    textTransform: "none",
    letterSpacing: 0.5,
  },
});

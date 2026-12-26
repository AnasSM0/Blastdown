import { useCallback } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { PressableFeedback } from "../src/components/PressableFeedback";
import { ReactorBackground } from "../src/components/ReactorBackground";
import { useEffectiveReducedMotion } from "../src/hooks/useEffectiveReducedMotion";
import {
  FAIR_PLAY_DAILY,
  FAIR_PLAY_INTRO,
  FAIR_PLAY_RULES_HEADING,
  fairPlayRules,
} from "../src/ui/fairPlayCopy";
import { colors, radius, spacing, typography } from "../src/ui/theme";

/** Fair play, opened from Settings: how pieces are dealt, in plain words.
 *  Shows text only; reads and writes nothing. */
export default function FairPlayScreen() {
  const router = useRouter();
  const reducedMotion = useEffectiveReducedMotion();
  const rules = fairPlayRules();

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [router]);

  return (
    <View style={styles.screen} testID="fair-play-screen">
      <ReactorBackground />
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <View style={styles.header}>
          <PressableFeedback
            onPress={handleBack}
            reducedMotion={reducedMotion}
            pressStyle="scale"
            accessibilityRole="button"
            accessibilityLabel="Back"
            testID="fair-play-back"
            hitSlop={8}
            style={styles.backHit}
          >
            <Text style={styles.back}>‹</Text>
          </PressableFeedback>
          <Text style={styles.title} accessibilityRole="header">
            FAIR PLAY
          </Text>
          <View style={styles.backSpacer} />
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          <View style={styles.card}>
            <Text style={styles.body} testID="fair-play-intro">
              {FAIR_PLAY_INTRO}
            </Text>
            <Text style={styles.body} testID="fair-play-heading">
              {FAIR_PLAY_RULES_HEADING}
            </Text>
            <View style={styles.list} accessibilityRole="list">
              {rules.map((rule, index) => (
                <View
                  key={rule}
                  style={styles.rule}
                  accessible
                  accessibilityLabel={`Rule ${index + 1} of ${rules.length}. ${rule}`}
                  testID={`fair-play-rule-${index + 1}`}
                >
                  <Text style={styles.bullet}>•</Text>
                  <Text style={[styles.body, styles.ruleText]}>{rule}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.body} testID="fair-play-daily">
              {FAIR_PLAY_DAILY}
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
      <StatusBar style="light" />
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
    paddingBottom: spacing.xl,
  },
  card: {
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.lg,
    gap: spacing.md,
  },
  body: {
    ...typography.body,
    color: colors.onSurface,
  },
  list: {
    gap: spacing.sm,
  },
  rule: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  bullet: {
    ...typography.body,
    color: colors.accent,
  },
  ruleText: {
    flex: 1,
  },
});

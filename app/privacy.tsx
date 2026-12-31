import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { PressableFeedback } from "../src/components/PressableFeedback";
import { ReactorBackground } from "../src/components/ReactorBackground";
import { PRIVACY_EFFECTIVE_DATE } from "../src/config/privacyPolicy";
import { useEffectiveReducedMotion } from "../src/hooks/useEffectiveReducedMotion";
import { useAdService, type PrivacyOptionsResult } from "../src/services/ads";
import { useStatisticsChoice } from "../src/state/StatisticsProvider";
import { colors, radius, spacing, typography } from "../src/ui/theme";

const PRIVACY_COPY = [
  [
    "ON THIS DEVICE",
    "BlastDown stores your active run, settings, tutorial status, best score, play totals, Daily Puzzle results and streak locally. BlastDown has no account system or cloud save.",
  ],
  [
    "ADVERTISING",
    "Optional Freeze, Defuse, Undo, continue and streak restore ads, and the ads shown between some runs, use Google Mobile Ads. The advertising SDK may process device identifiers, approximate location derived from network information, diagnostics, interactions, and ad performance data under your consent choices and Google's policies.",
  ],
  [
    "YOUR CHOICES",
    "Where required, Google's consent form appears before ads become eligible. You can revisit available advertising privacy choices below. Gameplay remains available if consent or advertising is unavailable.",
  ],
  [
    "DAILY PUZZLE",
    "To confirm today's date the game asks a Google server for the time. The request says nothing about you. The optional reminder is scheduled on this device only.",
  ],
] as const;

const STATISTICS_COPY =
  "Helps us see what works: how often the game is played, how runs end, which features are used. No name, account, advertising ID or device number is sent.";
const STATISTICS_LABEL = "Share anonymous statistics";

const RESULT_COPY: Record<PrivacyOptionsResult, string> = {
  shown: "Advertising privacy choices were updated.",
  "not-required": "No additional Google advertising choices are required for this device.",
  error: "Privacy choices are temporarily unavailable. Gameplay is unaffected; try again later.",
};

/** Release-compliance surface linked from Home and Settings. The hosted policy
 * remains the Play listing authority; this screen keeps the in-app entry useful
 * offline and exposes the SDK-owned UMP privacy form where required. */
export default function PrivacyScreen() {
  const router = useRouter();
  const ads = useAdService();
  const reducedMotion = useEffectiveReducedMotion();
  const statistics = useStatisticsChoice();
  const [result, setResult] = useState<PrivacyOptionsResult | null>(null);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [router]);

  const handleChoices = useCallback(() => {
    setResult(null);
    void ads.showPrivacyOptions().then(setResult);
  }, [ads]);

  return (
    <View style={styles.screen} testID="privacy-screen">
      <ReactorBackground />
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <View style={styles.header}>
          <PressableFeedback
            onPress={handleBack}
            reducedMotion={reducedMotion}
            pressStyle="scale"
            accessibilityRole="button"
            accessibilityLabel="Back"
            testID="privacy-back-button"
            hitSlop={8}
            style={styles.backHit}
          >
            <Text style={styles.back}>‹</Text>
          </PressableFeedback>
          <Text style={styles.title}>PRIVACY</Text>
          <View style={styles.backSpacer} />
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          {PRIVACY_COPY.map(([heading, body]) => (
            <View key={heading} style={styles.card}>
              <Text style={styles.heading}>{heading}</Text>
              <Text style={styles.body}>{body}</Text>
            </View>
          ))}
          <View style={styles.card}>
            <Text style={styles.heading}>ANONYMOUS STATISTICS</Text>
            <Text style={styles.body}>{STATISTICS_COPY}</Text>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{STATISTICS_LABEL}</Text>
              <Switch
                value={statistics.enabled}
                onValueChange={statistics.setEnabled}
                accessibilityLabel={STATISTICS_LABEL}
                testID="privacy-statistics-switch"
                trackColor={{ false: colors.outlineVariant, true: `${colors.accent}80` }}
                thumbColor={statistics.enabled ? colors.accent : colors.onSurfaceVariant}
              />
            </View>
          </View>
          <PressableFeedback
            onPress={handleChoices}
            reducedMotion={reducedMotion}
            accessibilityRole="button"
            accessibilityLabel="Open advertising privacy choices"
            testID="privacy-options-button"
            style={styles.choiceButton}
          >
            <Text style={styles.choiceLabel}>AD PRIVACY CHOICES</Text>
          </PressableFeedback>
          {result ? <Text style={styles.result}>{RESULT_COPY[result]}</Text> : null}
          <Text style={styles.footer}>{`Effective ${PRIVACY_EFFECTIVE_DATE}`}</Text>
        </ScrollView>
      </SafeAreaView>
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.appBackground },
  safe: { flex: 1, padding: spacing.xl, gap: spacing.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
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
  back: { ...typography.scoreMobile, fontSize: 30, lineHeight: 32, color: colors.onSurface },
  backSpacer: { width: 44 },
  title: { ...typography.title, fontSize: 26, lineHeight: 32, color: colors.onSurface },
  content: { gap: spacing.md, paddingBottom: spacing.xl },
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radius.panel,
    backgroundColor: colors.surfaceBg,
  },
  heading: { ...typography.labelCaps, color: colors.accent },
  body: { ...typography.body, color: colors.onSurfaceVariant, lineHeight: 22 },
  switchRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  switchLabel: { ...typography.body, flex: 1, color: colors.onSurface },
  choiceButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  choiceLabel: { ...typography.buttonText, color: colors.onAccent },
  result: { ...typography.body, textAlign: "center", color: colors.onSurface },
  footer: { ...typography.labelCaps, textAlign: "center", color: colors.onSurfaceVariant },
});

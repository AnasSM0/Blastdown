import { Animated, StyleSheet, Switch, Text, View } from "react-native";

import type { PersistedSettings } from "../../services/storage/schemas";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { useAppearAnimation } from "../../hooks/useAppearAnimation";
import { PressableFeedback } from "../PressableFeedback";

export type PauseSettingKey = "soundEnabled" | "musicEnabled" | "hapticsEnabled";

type PauseOverlayProps = {
  onResume: () => void;
  /** Left out where the run may not be restarted: a scored Daily try. */
  onRestart?: () => void;
  onHome: () => void;
  /** The player's saved choices, the same ones the Settings screen shows. */
  settings: Pick<PersistedSettings, PauseSettingKey>;
  onToggle: (key: PauseSettingKey | "reducedMotion", value: boolean) => void;
  /** Whether the player has asked for less motion. */
  reducedMotion?: boolean;
};

const SETTING_ROWS: { key: PauseSettingKey; id: string; label: string }[] = [
  { key: "soundEnabled", id: "sound", label: "SOUND EFFECTS" },
  { key: "musicEnabled", id: "music", label: "MUSIC" },
  { key: "hapticsEnabled", id: "haptics", label: "HAPTICS" },
];

/** Pause menu (Stitch 12). Resume, Restart and Home act on the run; sound,
 *  music, haptics and reduced motion change the saved settings at once. Holds
 *  no gameplay rules. */
export function PauseOverlay({
  onResume,
  onRestart,
  onHome,
  settings,
  onToggle,
  reducedMotion = false,
}: PauseOverlayProps) {
  const appear = useAppearAnimation(reducedMotion);
  return (
    <View style={styles.scrim} testID="pause-overlay" accessibilityLabel="Paused" accessible>
      <Animated.View key={appear.key} style={[styles.panel, appear.style]}>
        <Text style={styles.title}>PAUSED</Text>
        <Text style={styles.status}>YOUR GAME IS WAITING</Text>

        <PressableFeedback
          onPress={onResume}
          reducedMotion={reducedMotion}
          style={styles.resume}
          accessibilityRole="button"
          accessibilityLabel="Resume game"
          testID="resume-button"
        >
          <Text style={styles.resumeText}>▶ RESUME</Text>
        </PressableFeedback>

        <View style={styles.toggles}>
          {SETTING_ROWS.map((row) => (
            <View key={row.key} style={styles.toggleRow}>
              <Text style={styles.toggleLabel}>{row.label}</Text>
              <Switch
                value={settings[row.key]}
                onValueChange={(value) => onToggle(row.key, value)}
                accessibilityLabel={row.label}
                testID={`toggle-${row.id}`}
                trackColor={{ false: colors.outlineVariant, true: `${colors.accent}80` }}
                thumbColor={settings[row.key] ? colors.accent : colors.onSurfaceVariant}
              />
            </View>
          ))}
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>REDUCED MOTION</Text>
            <Switch
              value={reducedMotion}
              onValueChange={(value) => onToggle("reducedMotion", value)}
              accessibilityLabel="REDUCED MOTION"
              testID="toggle-reduced-motion"
              trackColor={{ false: colors.outlineVariant, true: `${colors.accent}80` }}
              thumbColor={reducedMotion ? colors.accent : colors.onSurfaceVariant}
            />
          </View>
        </View>

        <View style={styles.actions}>
          {onRestart ? (
            <PressableFeedback
              onPress={onRestart}
              reducedMotion={reducedMotion}
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel="Restart run"
              testID="pause-restart-button"
            >
              <Text style={styles.actionText}>Restart</Text>
            </PressableFeedback>
          ) : null}
          <PressableFeedback
            onPress={onHome}
            reducedMotion={reducedMotion}
            style={styles.action}
            accessibilityRole="button"
            accessibilityLabel="Go home"
            testID="pause-home-button"
          >
            <Text style={styles.actionText}>Home</Text>
          </PressableFeedback>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.scrim,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 15,
  },
  panel: {
    position: "relative",
    minWidth: 300,
    maxWidth: "90%",
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  title: {
    ...typography.title,
    fontSize: 30,
    lineHeight: 36,
    color: colors.onSurface,
    textAlign: "center",
  },
  status: {
    ...typography.labelCaps,
    marginTop: -spacing.md,
    letterSpacing: 1,
    color: colors.onSurfaceVariant,
    textAlign: "center",
  },
  resume: {
    minHeight: 52,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  resumeText: {
    ...typography.buttonText,
    color: colors.onAccent,
  },
  toggles: {
    gap: spacing.sm,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.xs,
  },
  toggleLabel: {
    ...typography.labelCaps,
    color: colors.onSurface,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.md,
  },
  action: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.board,
    backgroundColor: colors.boardBg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: {
    ...typography.buttonText,
    color: colors.onSurface,
  },
});

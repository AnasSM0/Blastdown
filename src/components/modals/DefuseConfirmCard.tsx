import { Animated, StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing, typography } from "../../ui/theme";
import { useAppearAnimation } from "../../hooks/useAppearAnimation";
import { PressableFeedback } from "../PressableFeedback";

type DefuseConfirmCardProps = {
  onConfirm: () => void;
  onCancel: () => void;
  /** Disables both actions while the reward is in flight (no double-spend). */
  busy?: boolean;
  /** A free defuse (a Daily's, or a run's first): no advertisement is mentioned. */
  free?: boolean;
  /** Effective reduced-motion for the appear transition + press feedback. */
  reducedMotion?: boolean;
};

/** Bottom confirm card for the rewarded defuse (Stitch 07). The targeted piece
 *  is highlighted on the board beneath; this only asks the player to spend the
 *  reward. "WATCH & DEFUSE" earns the ad, then the domain defuses the
 *  lowest-timer piece — the UI never picks the target itself. */
export function DefuseConfirmCard({
  onConfirm,
  onCancel,
  busy = false,
  free = false,
  reducedMotion = false,
}: DefuseConfirmCardProps) {
  const appear = useAppearAnimation(reducedMotion);
  return (
    <View style={styles.wrap} testID="defuse-confirm" accessible>
      <Animated.View key={appear.key} style={[styles.card, appear.style]}>
        <Text style={styles.prompt}>Defuse this piece?</Text>
        <PressableFeedback
          onPress={busy ? undefined : onConfirm}
          disabled={busy}
          reducedMotion={reducedMotion}
          style={[styles.confirm, busy && styles.busy]}
          accessibilityRole="button"
          accessibilityLabel={free ? "Defuse the piece" : "Watch an ad and defuse the piece"}
          accessibilityState={{ disabled: busy }}
          testID="defuse-confirm-button"
        >
          <Text style={styles.confirmText}>{free ? "DEFUSE" : "WATCH & DEFUSE"}</Text>
        </PressableFeedback>
        <PressableFeedback
          onPress={busy ? undefined : onCancel}
          disabled={busy}
          reducedMotion={reducedMotion}
          style={styles.cancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel defuse"
          accessibilityState={{ disabled: busy }}
          testID="defuse-cancel-button"
        >
          <Text style={styles.cancelText}>CANCEL</Text>
        </PressableFeedback>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    zIndex: 12,
  },
  card: {
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.lg,
    gap: spacing.sm,
    alignItems: "stretch",
  },
  prompt: {
    ...typography.buttonText,
    color: colors.onSurface,
    textAlign: "center",
    marginBottom: spacing.xs,
  },
  confirm: {
    minHeight: 48,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  busy: {
    opacity: 0.5,
  },
  confirmText: {
    ...typography.buttonText,
    color: colors.onAccent,
  },
  cancel: {
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
  },
});

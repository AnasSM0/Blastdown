import { StyleSheet, Text, View } from "react-native";

import { NO_AD_LINE, restoreOfferLine } from "../../ui/dailyCopy";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { PressableFeedback } from "../PressableFeedback";

type RestoreOfferProps = {
  offer: { count: number; endsToday: boolean };
  /** The last restore ad was unavailable or failed. */
  restoreFailed: boolean;
  disabled?: boolean;
  onRestore: () => void;
  reducedMotion?: boolean;
};

/** A broken streak's way back: the offer sentence and the small amber
 *  RESTORE STREAK button with its AD tag. Shared by the Home card and the
 *  Daily results. */
export function RestoreOffer({
  offer,
  restoreFailed,
  disabled = false,
  onRestore,
  reducedMotion,
}: RestoreOfferProps) {
  return (
    <View style={styles.offer} testID="daily-offer">
      <Text style={styles.stateLine}>{restoreOfferLine(offer.count, offer.endsToday)}</Text>
      {restoreFailed ? (
        <Text style={styles.stateLine} testID="daily-no-ad">
          {NO_AD_LINE}
        </Text>
      ) : null}
      <PressableFeedback
        reducedMotion={reducedMotion}
        pressStyle="scale"
        style={styles.restore}
        onPress={onRestore}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Restore streak. Watch an ad."
        accessibilityState={{ disabled }}
        testID="daily-restore"
      >
        <Text style={styles.restoreText}>RESTORE STREAK</Text>
        <View style={styles.adTag}>
          <Text style={styles.adText}>AD</Text>
        </View>
      </PressableFeedback>
    </View>
  );
}

const styles = StyleSheet.create({
  offer: { gap: spacing.xs },
  stateLine: {
    ...typography.labelCaps,
    fontSize: 12,
    lineHeight: 16,
    color: colors.onSurfaceVariant,
    textAlign: "center",
    textTransform: "none",
  },
  restore: {
    alignSelf: "flex-start",
    minHeight: 44,
    borderRadius: radius.button,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.accent,
  },
  restoreText: {
    ...typography.buttonText,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.5,
    color: colors.onAccent,
  },
  adTag: {
    backgroundColor: colors.onAccent,
    borderRadius: radius.cell * 2,
    paddingHorizontal: 4,
  },
  adText: { ...typography.labelCaps, fontSize: 10, lineHeight: 13, color: colors.accent },
});

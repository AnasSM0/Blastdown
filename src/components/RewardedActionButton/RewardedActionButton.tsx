import type { ReactNode } from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";

import { fonts, radius, spacing, typography } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";
import type { ThemePalette } from "../../ui/themes";
// The phase vocabulary is shared by both approved V1 reward surfaces.
import type { RewardActionPhase } from "../../ui/effects/rewardPhase";
import { PressableFeedback } from "../PressableFeedback";

export type { RewardActionPhase };

type RewardedDockActionBase = {
  label: string;
  glyph: string;
  onPress: () => void;
  disabled: boolean;
  unavailable?: boolean;
  /** Why the rules do not allow it now, in the button's own words. */
  reason?: string | null;
  /** Uses the player still has in this run. */
  usesLeft?: number;
  phase?: RewardActionPhase;
  rewarded?: boolean;
  testID: string;
};

export type RewardedActionBarProps = {
  freeze: RewardedDockActionBase & {
    active: boolean;
    placementsRemaining: number;
    /** No advertisement (a Daily's, or a run's first use): captioned FREE while usable. */
    free?: boolean;
  };
  defuse: RewardedDockActionBase & {
    selected: boolean;
    free?: boolean;
  };
  /** Take back the last move. `free` while the run's free undo is unspent. */
  undo?: RewardedDockActionBase & {
    free: boolean;
  };
  /** Effective reduced-motion, for the dock buttons' press feedback. */
  reducedMotion?: boolean;
};

type PresentationState =
  | "pending"
  | "active"
  | "selected"
  | "success"
  | "failure"
  | "cancelled"
  | "unapplied"
  | "unavailable"
  | "disabled"
  | "available";

type DockActionProps = RewardedDockActionBase & {
  engaged: "active" | "selected" | null;
  /** Caption shown when usable, in place of the uses left ("FREE"). */
  usableCaption?: string;
  accessibilityLabel: string;
  activeCaption?: ReactNode;
  reducedMotion?: boolean;
};

function presentationState({
  phase = "idle",
  engaged,
  disabled,
  unavailable = false,
}: Pick<DockActionProps, "phase" | "engaged" | "disabled" | "unavailable">): PresentationState {
  if (phase === "pending") {
    return "pending";
  }
  if (engaged) {
    return engaged;
  }
  if (phase !== "idle") {
    return phase;
  }
  if (disabled && unavailable) {
    return "unavailable";
  }
  if (disabled) {
    return "disabled";
  }
  return "available";
}

function stateStyle(theme: ThemePalette, state: PresentationState): ViewStyle {
  switch (state) {
    case "active":
      return {
        backgroundColor: theme.timerFrozen,
        borderColor: theme.timerFrozen,
        borderWidth: 2,
      };
    case "selected":
      return {
        borderColor: theme.accent,
        borderWidth: 2,
      };
    case "success":
      return { borderColor: theme.accent, borderWidth: 2 };
    case "failure":
      return { borderColor: theme.onSurfaceVariant, borderWidth: 2 };
    case "cancelled":
      return { borderColor: theme.outline, borderWidth: 1 };
    case "unapplied":
      return { borderColor: theme.onSurfaceVariant, borderWidth: 2, borderStyle: "dashed" };
    case "pending":
      return { borderColor: theme.timerWarning, borderWidth: 1, opacity: 0.72 };
    case "unavailable":
      return { borderColor: theme.outlineVariant, borderStyle: "dashed", opacity: 0.58 };
    case "disabled":
      return { borderColor: theme.outlineVariant, borderStyle: "solid", opacity: 0.4 };
    case "available":
      return { borderColor: theme.outlineVariant, borderStyle: "solid", opacity: 1 };
  }
}

function captionFor(
  state: PresentationState,
  reason: string | null | undefined,
  usesLeft: number | undefined,
  usableCaption: string | undefined,
): string {
  switch (state) {
    case "pending":
      return "…";
    case "selected":
      return "SELECTED";
    case "success":
      return "✓ DONE";
    case "failure":
      return "AD FAILED";
    case "cancelled":
      return "CANCELLED";
    case "unapplied":
      return "NOT APPLIED";
    case "unavailable":
      return reason ?? "LOCKED";
    case "disabled":
    case "available":
      if (usableCaption !== undefined) {
        return usableCaption;
      }
      return usesLeft === undefined ? "" : `${usesLeft} LEFT`;
    case "active":
      return "";
  }
}

/** A screen-reader hint conveying the button's current state — the equivalent of
 *  the visible caption/indicator for assistive tech. */
function stateHint(state: PresentationState, rewardedVisible: boolean): string | undefined {
  switch (state) {
    case "pending":
      return "Loading the rewarded ad";
    case "unavailable":
      return "Not available right now";
    case "disabled":
      return "Temporarily unavailable";
    case "success":
      return "Reward earned";
    case "failure":
      return "Ad failed, tap to try again";
    case "cancelled":
      return "Ad cancelled";
    case "unapplied":
      return "Ad finished but the reward could not be applied. Nothing was spent";
    case "available":
      return rewardedVisible ? "Watch a rewarded ad to use this" : undefined;
    case "active":
    case "selected":
      return undefined;
  }
}

function DockAction({
  label,
  glyph,
  onPress,
  disabled,
  unavailable = false,
  reason,
  usesLeft,
  phase = "idle",
  rewarded = false,
  testID,
  engaged,
  accessibilityLabel,
  activeCaption,
  usableCaption,
  reducedMotion,
}: DockActionProps) {
  const theme = useTheme();
  const state = presentationState({ phase, engaged, disabled, unavailable });
  const pending = state === "pending";
  const pressDisabled = disabled || pending;
  const rewardedVisible = state === "available" && rewarded;
  const active = state === "active";

  // A hint that conveys the CURRENT state to assistive tech (the visible captions
  // do this for sighted users). "available + rewarded" announces the rewarded-ad
  // cost, which is otherwise only shown as the visual "▷ AD" chip.
  const accessibilityHint = stateHint(state, rewardedVisible);

  return (
    <PressableFeedback
      onPress={pressDisabled ? undefined : onPress}
      disabled={pressDisabled}
      reducedMotion={reducedMotion}
      pressStyle="scale"
      style={[styles.action, { backgroundColor: theme.surfaceBg }, stateStyle(theme, state)]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: pressDisabled }}
      testID={testID}
    >
      <View
        style={[
          styles.glyphWell,
          {
            borderColor: active ? theme.boardBg : theme.outlineVariant,
            backgroundColor: active ? `${theme.boardBg}24` : theme.boardBg,
          },
        ]}
      >
        <Text
          style={[styles.glyph, { color: active ? theme.boardBg : theme.onSurface }]}
          allowFontScaling={false}
        >
          {glyph}
        </Text>
      </View>
      <View style={styles.copy}>
        <View style={styles.labelRow}>
          <Text
            style={[styles.label, { color: active ? theme.boardBg : theme.onSurface }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {label}
          </Text>
        </View>
        <View style={styles.captionRow}>
          {state === "active" && activeCaption ? (
            activeCaption
          ) : (
            <Text
              style={[
                styles.caption,
                {
                  color:
                    state === "failure" || state === "unapplied"
                      ? theme.onSurface
                      : theme.onSurfaceVariant,
                },
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              testID={`${testID}-caption`}
            >
              {captionFor(state, reason, usesLeft, usableCaption)}
            </Text>
          )}
        </View>
      </View>
      {rewardedVisible ? (
        <View
          style={[
            styles.rewardChip,
            { borderColor: theme.accent, backgroundColor: theme.surfaceBg },
          ]}
          testID={`${testID}-reward`}
        >
          <Text
            style={[styles.rewardText, { color: theme.accent }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            AD
          </Text>
        </View>
      ) : null}
    </PressableFeedback>
  );
}

function withUses(label: string, usesLeft: number | undefined): string {
  return usesLeft === undefined ? label : `${label}, ${usesLeft} left`;
}

export function RewardedActionBar({ freeze, defuse, undo, reducedMotion }: RewardedActionBarProps) {
  const theme = useTheme();

  return (
    <View style={styles.bar} testID="rewarded-action-bar">
      <DockAction
        {...freeze}
        label={freeze.active ? "FROZEN" : freeze.label}
        reducedMotion={reducedMotion}
        engaged={freeze.active ? "active" : null}
        usableCaption={freeze.free ? "FREE" : undefined}
        accessibilityLabel={
          freeze.active
            ? `Fuses frozen, ${freeze.placementsRemaining} ${
                freeze.placementsRemaining === 1 ? "move" : "moves"
              } left`
            : withUses("Freeze fuses for one move", freeze.usesLeft)
        }
        activeCaption={
          <Text
            style={[styles.caption, { color: theme.boardBg }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
            testID="freeze-moves-label"
          >
            {freeze.placementsRemaining} {freeze.placementsRemaining === 1 ? "MOVE" : "MOVES"}
          </Text>
        }
      />
      <DockAction
        {...defuse}
        reducedMotion={reducedMotion}
        engaged={defuse.selected ? "selected" : null}
        usableCaption={defuse.free ? "FREE" : undefined}
        accessibilityLabel={withUses("Defuse the lowest-timer piece", defuse.usesLeft)}
      />
      {undo ? (
        <DockAction
          {...undo}
          reducedMotion={reducedMotion}
          engaged={null}
          usableCaption={undo.free ? "FREE" : undefined}
          accessibilityLabel={
            undo.free ? "Undo the last move, free" : withUses("Undo the last move", undo.usesLeft)
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "relative",
    flexDirection: "row",
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  action: {
    flex: 1,
    minWidth: 48,
    minHeight: 62,
    paddingHorizontal: spacing.xs,
    paddingVertical: 6,
    borderWidth: 1,
    borderRadius: radius.panel,
    // Glyph above the words: three buttons share a 360-wide screen, and the
    // words must stay whole with text at 130%.
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  glyphWell: {
    width: 26,
    height: 26,
    borderWidth: 1,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: {
    fontSize: 14,
    lineHeight: 17,
  },
  copy: {
    alignSelf: "stretch",
    alignItems: "center",
    minWidth: 0,
  },
  labelRow: {
    minHeight: 18,
    flexDirection: "row",
    alignItems: "center",
  },
  // In the corner, so it never squeezes the label.
  rewardChip: {
    position: "absolute",
    top: 4,
    right: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 5,
    minWidth: 23,
    height: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  rewardText: {
    fontFamily: fonts.label,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "400",
    letterSpacing: 0.5,
  },
  label: {
    ...typography.buttonText,
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: 0.6,
  },
  captionRow: {
    minHeight: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  caption: {
    ...typography.labelCaps,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.7,
  },
});

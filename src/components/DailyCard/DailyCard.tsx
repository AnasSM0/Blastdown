import { StyleSheet, Text, View } from "react-native";

import type { DailyDate } from "../../domain/daily/dailyDate";
import type { DailyStatus } from "../../state/DailyProvider";
import {
  LOCKED_LINE,
  NO_AD_LINE,
  longDate,
  nextPuzzleLine,
  piecesLeftLine,
  restoreOfferLine,
  shortDate,
  streakDays,
  type WeekDot,
} from "../../ui/dailyCopy";
import { HEAT_COLORS } from "../../ui/effects/candy/tiers";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { PressableFeedback } from "../PressableFeedback";

export type DailyCardProps = {
  status: DailyStatus;
  /** Today, or the last confirmed date while the date is in doubt. */
  date: DailyDate | null;
  streak: number;
  week: readonly WeekDot[] | null;
  piecesLeft: number | null;
  todayResult: { score: number; stars: number } | null;
  nextPuzzleMs: number | null;
  canPractice: boolean;
  offer: { count: number; endsToday: boolean } | null;
  /** The last restore ad was unavailable or failed. */
  restoreFailed: boolean;
  restorePending?: boolean;
  disabled?: boolean;
  onPlay: () => void;
  onContinue: () => void;
  onPractice: () => void;
  onRestore: () => void;
  reducedMotion?: boolean;
};

type Action = { kind: "play" | "continue" | "practice"; label: string; amber: boolean };

function actionFor(status: DailyStatus, canPractice: boolean): Action | null {
  switch (status) {
    case "ready":
      return { kind: "play", label: "PLAY", amber: true };
    case "inProgress":
      return { kind: "continue", label: "CONTINUE", amber: true };
    case "done":
      return { kind: "practice", label: "PRACTICE", amber: false };
    case "locked":
      return canPractice ? { kind: "practice", label: "PRACTICE", amber: false } : null;
    default:
      return null;
  }
}

/** Whether the card's button is the amber one on Home. */
export function dailyCardIsPrimary(status: DailyStatus): boolean {
  return status === "ready" || status === "inProgress";
}

function Flame({ lit }: { lit: boolean }) {
  return (
    <View style={styles.flame} testID={lit ? "daily-flame-lit" : "daily-flame-unlit"}>
      <View style={[styles.flameOuter, { backgroundColor: lit ? FLAME_ORANGE : colors.outline }]} />
      {lit ? <View style={[styles.flameCore, { backgroundColor: colors.accent }]} /> : null}
    </View>
  );
}

function Stars({ count }: { count: number }) {
  return (
    <Text style={styles.small} allowFontScaling={false}>
      {[0, 1, 2].map((index) => (
        <Text key={index} style={{ color: index < count ? colors.accent : colors.outline }}>
          {index < count ? "★" : "☆"}
        </Text>
      ))}
    </Text>
  );
}

/** The Daily on Home: Week dots (docs/superpowers/specs/2026-12-21-v2-stage-3-daily-look.md). */
export function DailyCard({
  status,
  date,
  streak,
  week,
  piecesLeft,
  todayResult,
  nextPuzzleMs,
  canPractice,
  offer,
  restoreFailed,
  restorePending = false,
  disabled = false,
  onPlay,
  onContinue,
  onPractice,
  onRestore,
  reducedMotion,
}: DailyCardProps) {
  const action = actionFor(status, canPractice);
  const onAction =
    action?.kind === "play" ? onPlay : action?.kind === "continue" ? onContinue : onPractice;
  const dateText = date ? shortDate(date) : "";
  const label = [
    `Daily puzzle${date ? `, ${longDate(date)}` : ""}.`,
    `Streak ${streakDays(streak)}.`,
    status === "inProgress" && piecesLeft !== null ? `${piecesLeftLine(piecesLeft)}.` : null,
    status === "done" && todayResult
      ? `Today ${todayResult.score} points, ${todayResult.stars} of 3 stars.`
      : null,
    status === "locked" ? LOCKED_LINE : null,
    action ? `${action.label[0]}${action.label.slice(1).toLowerCase()}.` : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <View style={styles.card} testID="daily-card">
      <View style={styles.titleRow} accessible accessibilityLabel={label} testID="daily-summary">
        <View style={styles.titleText}>
          <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            DAILY PUZZLE
          </Text>
          <Text style={styles.small} numberOfLines={1} testID="daily-date-line">
            {dateText}
            {status === "inProgress" && piecesLeft !== null
              ? ` · ${piecesLeftLine(piecesLeft)}`
              : null}
          </Text>
          {status === "done" && todayResult ? (
            <View style={styles.resultRow} testID="daily-today-result">
              <Stars count={todayResult.stars} />
              <Text style={styles.small}>{` ${todayResult.score.toLocaleString("en-US")}`}</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.streak} testID="daily-streak">
          <Flame lit={streak > 0} />
          <Text style={[styles.title, { color: streak > 0 ? colors.onSurface : colors.outline }]}>
            {streak}
          </Text>
        </View>
      </View>

      {week ? (
        <View style={styles.week} testID="daily-week">
          {week.map((dot) => (
            <View key={dot.date} style={styles.dayColumn}>
              <View
                testID={`daily-dot-${dot.date}`}
                style={[
                  styles.dot,
                  dot.done ? styles.dotDone : styles.dotEmpty,
                  dot.today && !dot.done ? styles.dotToday : null,
                ]}
              >
                {dot.done ? (
                  <Text style={styles.tick} allowFontScaling={false}>
                    ✓
                  </Text>
                ) : null}
              </View>
              <Text style={styles.letter} allowFontScaling={false}>
                {dot.letter}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {action ? (
        <PressableFeedback
          reducedMotion={reducedMotion}
          pressStyle="scale"
          style={[styles.button, action.amber ? styles.buttonAmber : styles.buttonOutlined]}
          onPress={onAction}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${action.label[0]}${action.label.slice(1).toLowerCase()} the daily puzzle`}
          accessibilityState={{ disabled }}
          testID={`daily-${action.kind}`}
        >
          <Text
            style={[
              styles.buttonText,
              { color: action.amber ? colors.onAccent : colors.onSurface },
            ]}
          >
            {action.label}
          </Text>
        </PressableFeedback>
      ) : null}

      {status === "done" && nextPuzzleMs !== null ? (
        <Text style={styles.stateLine} testID="daily-next">
          {nextPuzzleLine(nextPuzzleMs)}
        </Text>
      ) : null}
      {status === "locked" ? (
        <Text style={styles.stateLine} testID="daily-locked">
          {LOCKED_LINE}
        </Text>
      ) : null}

      {offer ? (
        <View style={styles.offer} testID="daily-offer">
          <View style={styles.divider} />
          <Text style={styles.stateLine}>{restoreOfferLine(offer.count, offer.endsToday)}</Text>
          {restoreFailed ? (
            <Text style={styles.stateLine} testID="daily-no-ad">
              {NO_AD_LINE}
            </Text>
          ) : null}
          <PressableFeedback
            reducedMotion={reducedMotion}
            pressStyle="scale"
            style={[styles.restore, styles.buttonAmber]}
            onPress={onRestore}
            disabled={disabled || restorePending}
            accessibilityRole="button"
            accessibilityLabel="Restore streak. Watch an ad."
            accessibilityState={{ disabled: disabled || restorePending }}
            testID="daily-restore"
          >
            <Text style={[styles.restoreText, { color: colors.onAccent }]}>RESTORE STREAK</Text>
            <View style={styles.adTag}>
              <Text style={styles.adText}>AD</Text>
            </View>
          </PressableFeedback>
        </View>
      ) : null}
    </View>
  );
}

const DOT = 22;
/** The combo heat orange: the game's existing orange. */
const FLAME_ORANGE = HEAT_COLORS[3];

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.md,
    gap: spacing.sm,
  },
  titleRow: { flexDirection: "row", alignItems: "flex-start" },
  titleText: { flex: 1 },
  title: { ...typography.buttonText, fontSize: 18, lineHeight: 22, color: colors.onSurface },
  small: {
    ...typography.labelCaps,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.3,
    textTransform: "none",
    color: colors.onSurfaceVariant,
  },
  resultRow: { flexDirection: "row", alignItems: "center" },
  streak: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  flame: { width: 16, height: 20, alignItems: "center", justifyContent: "flex-end" },
  flameOuter: {
    width: 14,
    height: 14,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 7,
    borderBottomRightRadius: 7,
    transform: [{ rotate: "45deg" }],
    marginBottom: 2,
  },
  flameCore: {
    position: "absolute",
    bottom: 3,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  week: { flexDirection: "row", justifyContent: "space-between" },
  dayColumn: { alignItems: "center", gap: 2 },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dotDone: { backgroundColor: colors.accent },
  dotEmpty: { borderWidth: 1.5, borderColor: colors.outlineVariant },
  dotToday: { borderWidth: 2.5, borderColor: colors.onSurface },
  tick: { ...typography.labelCaps, fontSize: 13, lineHeight: 16, color: colors.onAccent },
  letter: { ...typography.labelCaps, fontSize: 11, lineHeight: 14, color: colors.onSurfaceVariant },
  button: {
    minHeight: 44,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  buttonAmber: { backgroundColor: colors.accent },
  buttonOutlined: { borderWidth: 1, borderColor: colors.outlineVariant },
  buttonText: { ...typography.buttonText, fontSize: 18, lineHeight: 22, letterSpacing: 1 },
  stateLine: {
    ...typography.labelCaps,
    fontSize: 12,
    lineHeight: 16,
    color: colors.onSurfaceVariant,
    textAlign: "center",
    textTransform: "none",
  },
  offer: { gap: spacing.xs },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.outlineVariant },
  restore: {
    alignSelf: "flex-start",
    minHeight: 44,
    borderRadius: radius.button,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  restoreText: { ...typography.buttonText, fontSize: 14, lineHeight: 18, letterSpacing: 0.5 },
  adTag: {
    backgroundColor: colors.onAccent,
    borderRadius: radius.cell * 2,
    paddingHorizontal: 4,
  },
  adText: { ...typography.labelCaps, fontSize: 10, lineHeight: 13, color: colors.accent },
});

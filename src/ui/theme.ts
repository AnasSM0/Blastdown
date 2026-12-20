import type { TextStyle } from "react-native";

/** Design tokens of the Gloss look the owner chose on 2026-12-17
 *  (docs/STYLE_GUIDE.md, art/blocks/looks.json), recoloured to "Bright dusk"
 *  on 2026-12-20 (night blue; blocks, accent and danger unchanged). Never
 *  gameplay values. */

/** Loaded font-family names (docs/STYLE_GUIDE.md typography). These are plain
 *  strings so any module can reference them without importing the font
 *  binaries — only src/ui/fonts.ts (used by the root layout) loads the actual
 *  faces via expo-font. Until a face loads, or if loading fails, React Native
 *  falls back to the system font for that name — a safe, automatic fallback. */
export const fonts = {
  /** Geist — UI text, labels, buttons, body. */
  uiRegular: "Geist_400Regular",
  uiSemiBold: "Geist_600SemiBold",
  /** JetBrains Mono — all numeric displays (score, timer, stat values). */
  monoMedium: "JetBrainsMono_500Medium",
  monoSemiBold: "JetBrainsMono_600SemiBold",
  monoBold: "JetBrainsMono_700Bold",
} as const;

export const colors = {
  /** The top of the screen gradient. Solid behind it, and on its own where no
   *  gradient is drawn. */
  appBackground: "#2B3BB5",
  /** Panels, buttons, the pause button. */
  surfaceBg: "#2A3BB0",
  /** The board: a dark well that stands out from the blue around it. */
  boardBg: "#141C58",
  boardFrame: "#8FA0FF",
  /** The one warm highlight: main buttons, stars, the goal bar. */
  accent: "#FFC24B",
  /** Text on top of `accent`. */
  onAccent: "#2A1620",
  onSurface: "#FFFFFF",
  onSurfaceVariant: "#D6DCFF",
  /** Readable as text on panels and the darker top and bottom. */
  outline: "#B8C2FF",
  /** Outlines of panels and buttons, and dividers. Not for text. */
  outlineVariant: "#7D8CFF",
  /** The empty part of a progress bar or an off switch. */
  track: "#2A3AA0",
  /** Only ever a fuse at 1 and what it does when it runs out. */
  danger: "#FF3B30",
  /** Dims the game behind a dialog. */
  scrim: "rgba(12, 16, 56, 0.86)",
} as const;

export type ThemeColor = keyof typeof colors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  screenPadding: 20,
  gridGutter: 2,
} as const;

export const radius = {
  /** Plain blocks drawn in code. Picture blocks use `cellRadius`. */
  cell: 2,
  board: 10,
  panel: 14,
  button: 18,
  pill: 999,
} as const;

/** Corner of a board cell, in step with the baked block pictures
 *  (`cornerRatio` in art/blocks/looks.json). */
export function cellRadius(size: number): number {
  return size * 0.18;
}

export const typography = {
  body: {
    fontFamily: fonts.uiRegular,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "400",
    color: colors.onSurface,
  },
  buttonText: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    letterSpacing: 0.3,
    color: colors.onSurface,
  },
  labelCaps: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: colors.onSurfaceVariant,
  },
  timerMono: {
    fontFamily: fonts.monoMedium,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: "500",
    color: colors.onSurface,
  },
  scoreMobile: {
    fontFamily: fonts.monoBold,
    fontSize: 36,
    lineHeight: 40,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    color: colors.onSurface,
  },
  numericValue: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    color: colors.onSurface,
  },
} satisfies Record<string, TextStyle>;

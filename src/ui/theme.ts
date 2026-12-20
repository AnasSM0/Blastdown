import type { TextStyle } from "react-native";

/** Design tokens of the Gloss look the owner chose on 2026-12-17
 *  (docs/STYLE_GUIDE.md, art/blocks/looks.json), recoloured to "Bright dusk"
 *  on 2026-12-20 (night blue; blocks, accent and danger unchanged). Never
 *  gameplay values. */

/** Loaded font-family names (docs/STYLE_GUIDE.md typography): the "Candy"
 *  lettering the owner picked on 2026-12-20. These are plain strings so any
 *  module can reference them without importing the font binaries — only
 *  src/ui/fonts.ts loads the faces, and the same files are built into the
 *  Android app. Until a face loads, or if loading fails, React Native falls
 *  back to the system font for that name — a safe, automatic fallback. */
export const fonts = {
  /** Lilita One — everything that shouts: numbers, titles, buttons. */
  display: "LilitaOne_400Regular",
  /** Nunito 700 — everything that explains: body text, hints, messages. */
  body: "Nunito_700Bold",
  /** Nunito 800 — small capital labels. */
  label: "Nunito_800ExtraBold",
} as const;

/** The weight to ask each face for: always 400. Every loaded family is one
 *  file that already carries its weight (Nunito_800ExtraBold is the 800 face).
 *  On Android a weight of 700 or more makes React Native look for a
 *  `<family>_bold.ttf` file, and without one the text is drawn in the system
 *  face, so no style may ask for more than 400 next to a loaded family. */
export const FACE_WEIGHT: Readonly<Record<string, TextStyle["fontWeight"]>> = {
  [fonts.display]: "400",
  [fonts.body]: "400",
  [fonts.label]: "400",
};

/** The solid drop under the score and titles. Android draws no text shadow
 *  with radius 0, so it carries a radius of 1. */
export const displayShadow = {
  textShadowColor: "#1A2270",
  textShadowOffset: { width: 0, height: 3 },
  textShadowRadius: 1,
} as const satisfies TextStyle;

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
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "400",
    color: colors.onSurface,
  },
  buttonText: {
    fontFamily: fonts.display,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "400",
    letterSpacing: 0.6,
    color: colors.onSurface,
  },
  labelCaps: {
    fontFamily: fonts.label,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "400",
    letterSpacing: 1,
    textTransform: "uppercase",
    color: colors.onSurfaceVariant,
  },
  /** Screen and panel titles (PAUSED, NEW BEST!, tutorial steps). */
  title: {
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "400",
    letterSpacing: 0.5,
    color: colors.onSurface,
    ...displayShadow,
  },
  timerMono: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: "400",
    color: colors.onSurface,
  },
  scoreMobile: {
    fontFamily: fonts.display,
    fontSize: 44,
    lineHeight: 48,
    fontWeight: "400",
    color: colors.onSurface,
    ...displayShadow,
  },
  numericValue: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "400",
    color: colors.onSurface,
  },
} satisfies Record<string, TextStyle>;

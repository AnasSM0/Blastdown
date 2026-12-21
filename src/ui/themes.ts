import type { PieceColorId } from "../config/balance";
import { colors as gloss } from "./theme";

/** A complete visual theme. Themes are purely cosmetic — they remap colors and
 *  glow only, never gameplay. Block colors stay keyed by the domain colorIds,
 *  so the engine is untouched; a theme just gives each a hue. */
export type ThemePalette = {
  id: string;
  name: string;
  // Price and unlock status live in the authoritative catalog
  // (src/economy/themeCatalog.ts), not here — a palette is colors only.

  appBackground: string;
  surfaceBg: string;
  boardBg: string;
  boardFrame: string;
  gridLine: string;

  /** Board-frame depth (P1-3), all decorative and low contrast: `frameInner`
   *  is a fine inner-border ring just inside the outer frame, `frameBevel` a
   *  subtle top inset highlight, `frameCorner` the small theme-aware corner
   *  accents. Never gameplay-critical. */
  boardFrameInner: string;
  boardFrameBevel: string;
  boardFrameCorner: string;

  /** Empty-cell presentation (P1-3): `emptyCell` is a subdued fill that reveals
   *  the 8×8 structure (distinct from the board panel, rubble, and previews);
   *  `emptyCellBorder` its subtle divider. */
  emptyCell: string;
  emptyCellBorder: string;
  /** A darker top edge inside an empty cell, so the cell reads as sunk. */
  emptyCellEdge: string;

  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  /** The empty part of a progress bar (the goal track). */
  track: string;
  /** Inside of a fuse badge (not at 1). The native candy stage draws its
   *  badges in the same colour (`DARK` in CandyStageView.kt). */
  badgeFill: string;
  /** Soft light behind the board, with its strength in the alpha. */
  boardGlow: string;
  /** The raised shelf the pieces in hand sit on: a top-to-bottom fill, its
   *  outline and the darker lip along its bottom edge. */
  shelf: { top: string; bottom: string; lip: string; border: string };

  /** The block hues, keyed by domain colorId. */
  block: Record<PieceColorId, string>;

  timerNormal: string;
  timerWarning: string;
  timerCritical: string;
  /** Inside of the badge at 1. */
  timerCriticalFill: string;
  /** Frozen-timer cue (P1-5): an icy tone for the paused/frozen badge ring and
   *  numeral. A cool blue reads as "freeze" across every theme, warm or cool,
   *  and stays distinct from the normal/warning/critical timer hues. */
  timerFrozen: string;

  /** Cracked-rubble material (P1-6). `rubbleFill` is the graphite/basalt base,
   *  `rubbleEdge` a darker border for the damaged tile, `rubbleFacet` a subtle
   *  broken-surface patch for depth, `rubbleCrack` the dark fracture lines, and
   *  `rubbleFissure` a restrained warm ember seam. Low visual priority — rubble
   *  reads as blocked/damaged, never as a normal block. */
  rubbleFill: string;
  rubbleEdge: string;
  rubbleFacet: string;
  rubbleCrack: string;
  rubbleFissure: string;

  score: string;
  accent: string;
  /** Text and icons on top of `accent`. */
  onAccent: string;

  /** The screen behind everything runs from `base` at the top through
   *  `middle` to `glow` at the bottom. The other three only feed the optional
   *  Skia board. */
  background: {
    base: string;
    middle: string;
    glow: string;
    seam: string;
    grid: string;
    corner: string;
  };

  /** Glow strength. 0 means no glow, as in the Gloss look. */
  glow: number;
};

export const DEFAULT_THEME_ID = "neon-reactor";

/** The only palette the app shows: the Gloss look in Bright dusk colours
 *  (2026-12-20). It keeps the stored id
 *  `neon-reactor`, so old saves stay valid. */
const reactor: ThemePalette = {
  id: DEFAULT_THEME_ID,
  name: "Reactor",
  appBackground: gloss.appBackground,
  surfaceBg: gloss.surfaceBg,
  boardBg: gloss.boardBg,
  boardFrame: gloss.boardFrame,
  gridLine: gloss.boardFrame,
  boardFrameInner: "#2A3790",
  boardFrameBevel: "#4656C8",
  boardFrameCorner: "#B4C0FF",
  emptyCell: "#1D287A",
  emptyCellBorder: "#18216C",
  emptyCellEdge: "#0D1347",
  onSurface: gloss.onSurface,
  onSurfaceVariant: gloss.onSurfaceVariant,
  outline: gloss.outline,
  outlineVariant: gloss.outlineVariant,
  track: gloss.track,
  // Kept the dark of the badges the owner saw on the choice page.
  badgeFill: "#1A1014",
  boardGlow: "#9FB0FF55",
  shelf: { top: "#4C5EE0", bottom: "#3A4AC2", lip: "#24318F", border: "#7D8CFF" },
  block: {
    cyan: "#2FA8FF",
    purple: "#A45CFF",
    amber: "#FFB21F",
    green: "#35CC6B",
    pink: "#FF6FB1",
  },
  timerNormal: gloss.onSurface,
  timerWarning: gloss.accent,
  timerCritical: gloss.danger,
  // Deeper than the rim: the number on it needs 4.5:1.
  timerCriticalFill: "#D8281E",
  timerFrozen: "#9FEBFF",
  rubbleFill: "#63505A",
  rubbleEdge: "#30262B",
  rubbleFacet: "#7D6672",
  rubbleCrack: "#1C1619",
  rubbleFissure: "#8F7783",
  score: gloss.onSurface,
  accent: gloss.accent,
  onAccent: gloss.onAccent,
  background: {
    base: "#2B3BB5",
    middle: "#4A5DE8",
    glow: "#2F3FC0",
    seam: "#3A4BD0",
    grid: "#1D287A",
    corner: "#8FA0FF",
  },
  glow: 0,
};

const arctic: ThemePalette = {
  id: "arctic",
  name: "Arctic",
  appBackground: "#03080F",
  surfaceBg: "#0C1A2A",
  boardBg: "#0A1622",
  boardFrame: "#1E3A4C",
  gridLine: "#1E3A4C",
  boardFrameInner: "#2E5065",
  boardFrameBevel: "#3A5E73",
  boardFrameCorner: "#4E86A0",
  emptyCell: "#0E1E2E",
  emptyCellBorder: "#26485C",
  emptyCellEdge: "#26485C",
  onSurface: "#E6F6FF",
  onSurfaceVariant: "#A9C7D8",
  outline: "#5E8298",
  outlineVariant: "#274355",
  track: "#274355",
  badgeFill: "#03080F",
  boardGlow: "#00000000",
  shelf: { top: "#0C1A2A", bottom: "#0C1A2A", lip: "#0A1622", border: "#1E3A4C" },
  block: {
    cyan: "#7DE3FF",
    purple: "#8AB4FF",
    amber: "#E8F6FF",
    green: "#9FF0D0",
    pink: "#D3B8FF",
  },
  timerNormal: "#7DE3FF",
  timerWarning: "#FFD27D",
  timerCritical: "#FF6B8B",
  timerCriticalFill: "#D8281E",
  timerFrozen: "#CFF3FF",
  rubbleFill: "#20323F",
  rubbleEdge: "#122029",
  rubbleFacet: "#294050",
  rubbleCrack: "#0E1A22",
  rubbleFissure: "#C77A5A",
  score: "#7DE3FF",
  accent: "#8AB4FF",
  onAccent: "#03080F",
  background: {
    base: "#04090F",
    middle: "#0B1A2A",
    glow: "#0B1A2A",
    seam: "#173141",
    grid: "#0A141F",
    corner: "#1E3A4C",
  },
  glow: 0.9,
};

const magma: ThemePalette = {
  id: "magma",
  name: "Magma",
  appBackground: "#0A0503",
  surfaceBg: "#1E0E08",
  boardBg: "#160A06",
  boardFrame: "#3A1D12",
  gridLine: "#3A1D12",
  boardFrameInner: "#54301F",
  boardFrameBevel: "#603824",
  boardFrameCorner: "#8A5A34",
  emptyCell: "#1E0F08",
  emptyCellBorder: "#4A281A",
  emptyCellEdge: "#4A281A",
  onSurface: "#FFE9DC",
  onSurfaceVariant: "#D8A88F",
  outline: "#9A6146",
  outlineVariant: "#4A2417",
  track: "#4A2417",
  badgeFill: "#0A0503",
  boardGlow: "#00000000",
  shelf: { top: "#1E0E08", bottom: "#1E0E08", lip: "#160A06", border: "#3A1D12" },
  block: {
    cyan: "#FFB347",
    purple: "#FF5A3C",
    amber: "#FFD23F",
    green: "#E0C27A",
    pink: "#FF8FA0",
  },
  timerNormal: "#FFB347",
  timerWarning: "#FF7A1A",
  timerCritical: "#FF2E2E",
  timerCriticalFill: "#D8281E",
  timerFrozen: "#9AD9FF",
  rubbleFill: "#2A1811",
  rubbleEdge: "#160B07",
  rubbleFacet: "#3A241A",
  rubbleCrack: "#140A06",
  rubbleFissure: "#D2662E",
  score: "#FF7A1A",
  accent: "#FFB347",
  onAccent: "#0A0503",
  background: {
    base: "#0A0604",
    middle: "#1B0D07",
    glow: "#1B0D07",
    seam: "#301810",
    grid: "#150A06",
    corner: "#3A1D12",
  },
  glow: 1.2,
};

const voidTheme: ThemePalette = {
  id: "void",
  name: "Void",
  appBackground: "#040308",
  surfaceBg: "#120C1F",
  boardBg: "#0C0817",
  boardFrame: "#241738",
  gridLine: "#241738",
  boardFrameInner: "#3D2A5A",
  boardFrameBevel: "#463263",
  boardFrameCorner: "#6B4E90",
  emptyCell: "#130D22",
  emptyCellBorder: "#33244C",
  emptyCellEdge: "#33244C",
  onSurface: "#ECE4FF",
  onSurfaceVariant: "#B6A6D2",
  outline: "#6B5990",
  outlineVariant: "#2E2046",
  track: "#2E2046",
  badgeFill: "#040308",
  boardGlow: "#00000000",
  shelf: { top: "#120C1F", bottom: "#120C1F", lip: "#0C0817", border: "#241738" },
  block: {
    cyan: "#C77DFF",
    purple: "#7B2FFF",
    amber: "#FF6EC7",
    green: "#7DC8FF",
    pink: "#FFA6E0",
  },
  timerNormal: "#C77DFF",
  timerWarning: "#FFB86C",
  timerCritical: "#FF4D6D",
  timerCriticalFill: "#D8281E",
  timerFrozen: "#A9DBFF",
  rubbleFill: "#1C1430",
  rubbleEdge: "#0E0A1B",
  rubbleFacet: "#271B40",
  rubbleCrack: "#0C0818",
  rubbleFissure: "#B4506A",
  score: "#C77DFF",
  accent: "#FF6EC7",
  onAccent: "#040308",
  background: {
    base: "#050409",
    middle: "#130C22",
    glow: "#130C22",
    seam: "#241738",
    grid: "#0F0A1B",
    corner: "#33224E",
  },
  glow: 1.1,
};

const solar: ThemePalette = {
  id: "solar",
  name: "Solar",
  appBackground: "#0B0703",
  surfaceBg: "#211608",
  boardBg: "#181005",
  boardFrame: "#3E2C12",
  gridLine: "#3E2C12",
  boardFrameInner: "#543D1C",
  boardFrameBevel: "#604824",
  boardFrameCorner: "#8A6A34",
  emptyCell: "#20160A",
  emptyCellBorder: "#4A3518",
  emptyCellEdge: "#4A3518",
  onSurface: "#FFF4DE",
  onSurfaceVariant: "#D8BE8C",
  outline: "#9A7A44",
  outlineVariant: "#4A3518",
  track: "#4A3518",
  badgeFill: "#0B0703",
  boardGlow: "#00000000",
  shelf: { top: "#211608", bottom: "#211608", lip: "#181005", border: "#3E2C12" },
  block: {
    cyan: "#FFD447",
    purple: "#FF9E2C",
    amber: "#FFF08A",
    green: "#CFE07A",
    pink: "#FFB08A",
  },
  timerNormal: "#FFD447",
  timerWarning: "#FF9E2C",
  timerCritical: "#FF5230",
  timerCriticalFill: "#D8281E",
  timerFrozen: "#8FD8FF",
  rubbleFill: "#2A1E0C",
  rubbleEdge: "#160F05",
  rubbleFacet: "#392A12",
  rubbleCrack: "#130D04",
  rubbleFissure: "#CF6A2E",
  score: "#FFD447",
  accent: "#FF9E2C",
  onAccent: "#0B0703",
  background: {
    base: "#0B0804",
    middle: "#1C1207",
    glow: "#1C1207",
    seam: "#301F0C",
    grid: "#150E06",
    corner: "#3E2C12",
  },
  glow: 1.05,
};

export const THEMES: readonly ThemePalette[] = [reactor, arctic, magma, voidTheme, solar];

const THEME_BY_ID = new Map(THEMES.map((theme) => [theme.id, theme]));

/** Resolve a persisted themeId to a palette, falling back to Reactor for an
 *  unknown id so a corrupt/old setting never breaks rendering. */
export function resolveTheme(themeId: string | undefined): ThemePalette {
  return (themeId && THEME_BY_ID.get(themeId)) || reactor;
}

/** Block hue for a domain colorId under a theme (defaults to the outline for an
 *  unknown id, mirroring the previous pieceColor behavior). */
export function blockColor(theme: ThemePalette, colorId: string): string {
  return Object.hasOwn(theme.block, colorId) ? theme.block[colorId as PieceColorId] : theme.outline;
}

/** Coloured glow, scaled by the theme's glow factor. Nothing when that is 0. */
export function glowFor(theme: ThemePalette, color: string, intensity: "low" | "high") {
  const high = intensity === "high";
  return {
    shadowColor: color,
    shadowOpacity: theme.glow > 0 ? 0.6 : 0,
    shadowRadius: (high ? 20 : 8) * theme.glow,
    shadowOffset: { width: 0, height: 0 },
    elevation: Math.round((high ? 12 : 6) * theme.glow),
  };
}

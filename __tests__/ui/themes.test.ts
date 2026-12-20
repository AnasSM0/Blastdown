import {
  THEMES,
  DEFAULT_THEME_ID,
  resolveTheme,
  blockColor,
  glowFor,
  type ThemePalette,
} from "../../src/ui/themes";
import { PIECE_COLOR_IDS } from "../../src/config/balance";
import looks from "../../art/blocks/looks.json";

const HEX = /^#[0-9a-fA-F]{6}$/;

const REQUIRED_COLOR_FIELDS: (keyof ThemePalette)[] = [
  "appBackground",
  "surfaceBg",
  "boardBg",
  "boardFrame",
  "gridLine",
  "onSurface",
  "onSurfaceVariant",
  "outline",
  "outlineVariant",
  "timerNormal",
  "timerWarning",
  "timerCritical",
  "timerFrozen",
  "timerCriticalFill",
  "onAccent",
  "rubbleFill",
  "rubbleEdge",
  "rubbleFacet",
  "rubbleCrack",
  "rubbleFissure",
  "score",
  "accent",
];

describe("theme palettes", () => {
  it("ships exactly the five approved themes with unique ids", () => {
    expect(THEMES).toHaveLength(5);
    const ids = THEMES.map((theme) => theme.id);
    expect(new Set(ids).size).toBe(5);
    expect(ids).toEqual(["neon-reactor", "arctic", "magma", "void", "solar"]);
  });

  it("gives the default theme the Gloss values the owner approved", () => {
    const gloss = looks.gloss;
    const theme = resolveTheme(undefined);
    expect(theme.block).toEqual(gloss.blocks);
    expect(theme).toMatchObject({
      appBackground: gloss.background[0],
      surfaceBg: gloss.panel,
      boardBg: gloss.board,
      boardFrame: gloss.boardFrame,
      emptyCell: gloss.emptyCell,
      emptyCellBorder: gloss.emptyCellEdge,
      onSurface: gloss.text,
      onSurfaceVariant: gloss.textMuted,
      accent: gloss.accent,
      onAccent: gloss.accentText,
      timerCritical: gloss.danger,
      rubbleFill: gloss.rubble,
    });
    expect([theme.background.base, theme.background.middle, theme.background.glow]).toEqual(
      gloss.background,
    );
  });

  it("paints the Bright dusk colours the owner picked (2026-12-20)", () => {
    const theme = resolveTheme(undefined);
    expect(theme).toMatchObject({
      appBackground: "#2B3BB5",
      surfaceBg: "#2A3BB0",
      outlineVariant: "#7D8CFF",
      boardBg: "#141C58",
      boardFrame: "#8FA0FF",
      emptyCell: "#1D287A",
      onSurface: "#FFFFFF",
      onSurfaceVariant: "#D6DCFF",
      track: "#2A3AA0",
      accent: "#FFC24B",
      onAccent: "#2A1620",
      timerCritical: "#FF3B30",
      shelf: { top: "#4C5EE0", bottom: "#3A4AC2", lip: "#24318F", border: "#7D8CFF" },
    });
    expect(theme.boardGlow.toUpperCase()).toMatch(/^#9FB0FF[0-9A-F]{2}$/);
    expect(theme.background).toMatchObject({ base: "#2B3BB5", middle: "#4A5DE8", glow: "#2F3FC0" });
  });

  it("includes the Reactor default palette", () => {
    expect(THEMES.some((theme) => theme.id === DEFAULT_THEME_ID)).toBe(true);
  });

  it("defines every required color and every block hue per theme", () => {
    for (const theme of THEMES) {
      for (const field of REQUIRED_COLOR_FIELDS) {
        expect(String(theme[field])).toMatch(HEX);
      }
      for (const colorId of PIECE_COLOR_IDS) {
        expect(theme.block[colorId]).toMatch(HEX);
      }
      expect(new Set(Object.values(theme.block)).size).toBe(PIECE_COLOR_IDS.length);
      expect(theme.glow).toBeGreaterThanOrEqual(0);
    }
  });

  it("defines a valid reactor-background token set for every theme (P1-2)", () => {
    for (const theme of THEMES) {
      const bg = theme.background;
      for (const field of ["base", "middle", "glow", "seam", "grid", "corner"] as const) {
        expect(bg[field]).toMatch(HEX);
      }
    }
  });

  it("defines valid board-frame and empty-cell tokens for every theme (P1-3)", () => {
    for (const theme of THEMES) {
      for (const field of [
        "boardFrameInner",
        "boardFrameBevel",
        "boardFrameCorner",
        "emptyCell",
        "emptyCellBorder",
        "emptyCellEdge",
        "track",
        "badgeFill",
      ] as const) {
        expect(theme[field]).toMatch(HEX);
      }
    }
  });

  it("keeps the empty-cell fill distinct from the board panel and rubble (P1-3)", () => {
    for (const theme of THEMES) {
      // Empty cells must read as their own surface, not the board void or rubble.
      expect(theme.emptyCell).not.toBe(theme.boardBg);
      expect(theme.emptyCell).not.toBe(theme.rubbleFill);
      expect(theme.emptyCellBorder).not.toBe(theme.emptyCell);
    }
  });

  it("keeps the four timer states mutually distinct in every theme (P1-9)", () => {
    for (const theme of THEMES) {
      // Normal / warning / critical / frozen must each read differently — the
      // frozen cue in particular must never collide with a live-timer color, so
      // "paused" is unambiguous in every theme. (Non-color cues also back these
      // up in the badge itself; this guards the color layer.)
      const timers = [
        theme.timerNormal,
        theme.timerWarning,
        theme.timerCritical,
        theme.timerFrozen,
      ];
      expect(new Set(timers).size).toBe(4);
    }
  });

  it("defines a readable, layered rubble material for every theme (P1-6)", () => {
    for (const theme of THEMES) {
      // The rubble tile reads via contrast between its own layers…
      expect(theme.rubbleEdge).not.toBe(theme.rubbleFill);
      expect(theme.rubbleCrack).not.toBe(theme.rubbleFill);
      expect(theme.rubbleFacet).not.toBe(theme.rubbleFill);
      // …and stays distinct from empty cells and the block hues so rubble
      // never reads as a normal block.
      expect(theme.rubbleFill).not.toBe(theme.emptyCell);
      expect(Object.values(theme.block)).not.toContain(theme.rubbleFill);
    }
  });
});

describe("resolveTheme", () => {
  it("resolves a known id and falls back to Reactor for unknown/undefined", () => {
    expect(resolveTheme("arctic").id).toBe("arctic");
    expect(resolveTheme(undefined).id).toBe(DEFAULT_THEME_ID);
    expect(resolveTheme("does-not-exist").id).toBe(DEFAULT_THEME_ID);
  });
});

describe("blockColor and glowFor", () => {
  it("maps the domain colorIds to the theme's block hues", () => {
    const arctic = resolveTheme("arctic");
    for (const colorId of PIECE_COLOR_IDS) {
      expect(blockColor(arctic, colorId)).toBe(arctic.block[colorId]);
    }
    expect(blockColor(arctic, "unknown")).toBe(arctic.outline);
  });

  it("scales glow radius by the theme's glow factor", () => {
    const magma = resolveTheme("magma"); // glow 1.2
    const low = glowFor(magma, "#FFFFFF", "low");
    expect(low.shadowRadius).toBeCloseTo(8 * magma.glow);
  });
});

import { getBadgeVisual } from "../../src/components/TimerBadge/timerBadgeStyle";
import { PIECE_COLOR_IDS } from "../../src/config/balance";
import { colors } from "../../src/ui/theme";
import { blockColor, resolveTheme } from "../../src/ui/themes";

const theme = resolveTheme(undefined);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("Gloss look", () => {
  it("keeps every text colour readable on every surface", () => {
    const surfaces = [
      theme.background.base,
      theme.background.glow,
      theme.surfaceBg,
      theme.boardBg,
      colors.appBackground,
      colors.surfaceBg,
    ];
    const text = [
      theme.onSurface,
      theme.onSurfaceVariant,
      theme.outline,
      theme.accent,
      theme.score,
      colors.onSurface,
      colors.onSurfaceVariant,
      colors.outline,
      colors.accent,
    ];
    for (const surface of surfaces) {
      for (const color of text) {
        expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps white text readable on the light middle of the background", () => {
    // Bright dusk: the middle of the screen is the lightest blue. Only white
    // passes 4.5:1 there; second text and the accent are kept to panels and the
    // darker top and bottom, and pass 3:1 for large text.
    expect(contrast(theme.onSurface, theme.background.middle)).toBeGreaterThanOrEqual(4.5);
    for (const color of [theme.onSurfaceVariant, theme.accent, theme.outline]) {
      expect(contrast(color, theme.background.middle)).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the label on a filled button readable", () => {
    expect(contrast(theme.onAccent, theme.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.onAccent, colors.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["normal", "caution", "warning", "urgent"] as const)(
    "keeps the fuse number readable in the %s badge, frozen or not",
    (state) => {
      for (const frozen of [false, true]) {
        const badge = getBadgeVisual(state, frozen, theme);
        expect(contrast(badge.numeralColor, badge.fill)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("keeps red for a fuse at 1", () => {
    const isRed = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
      return r > 180 && g < 90 && b < 90;
    };
    expect(isRed(theme.timerCritical)).toBe(true);
    expect(PIECE_COLOR_IDS.map((id) => blockColor(theme, id)).filter(isRed)).toEqual([]);
    expect(
      [theme.accent, theme.score, theme.timerWarning, theme.timerNormal].filter(isRed),
    ).toEqual([]);
  });
});

import { blockColor, type ThemePalette } from "./themes";

/** One renderer-neutral treatment for a predicted completed line. Row and
 * column lanes deliberately share it, so their translucent fills compound at
 * intersections without any per-cell special case. */
export type PreClearVisual = Readonly<{
  fill: string;
  edge: string;
  edgeWidth: number;
}>;

export const PRE_CLEAR_PULSE_MIN = 0.5;
export const PRE_CLEAR_PULSE_MS = 345;

function withAlpha(color: string, alpha: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : color;
}

/** The lines take the colour of the piece that would clear them. */
export function preClearVisual(theme: ThemePalette, colorId?: string): PreClearVisual {
  const color = colorId === undefined ? theme.accent : blockColor(theme, colorId);
  return {
    // 0x80 ~= 50%; the shared pulse gently falls away from that peak without
    // impersonating the post-placement celebration.
    fill: withAlpha(color, "80"),
    edge: withAlpha(color, "A6"),
    edgeWidth: 1,
  };
}

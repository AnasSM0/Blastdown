import { renderHook } from "@testing-library/react-native";
import { useFonts } from "expo-font";
import type { TextStyle } from "react-native";

import { useAppFonts } from "../../src/ui/fonts";
import { FACE_WEIGHT, fonts, typography } from "../../src/ui/theme";

jest.mock("expo-font", () => ({ useFonts: jest.fn(() => [true, null]) }));

const LILITA = "LilitaOne_400Regular";

/** The typography tokens reference the loaded font families by name. React
 *  Native renders the system fallback for any name whose face has not loaded
 *  (or failed to load), so wiring the names is what makes the fallback safe. */
describe("Candy lettering", () => {
  it("loads exactly Lilita One and Nunito 700 and 800", async () => {
    await renderHook(() => useAppFonts());
    const loaded = Object.keys(jest.mocked(useFonts).mock.calls[0][0] as object).sort();
    expect(loaded).toEqual([LILITA, "Nunito_700Bold", "Nunito_800ExtraBold"]);
    expect(Object.values(fonts).sort()).toEqual(loaded);
  });

  it("names the roles: display shouts, body and label explain", () => {
    expect(fonts.display).toBe(LILITA);
    expect(fonts.body).toBe("Nunito_700Bold");
    expect(fonts.label).toBe("Nunito_800ExtraBold");
  });

  // Each loaded family is one file that already carries its weight. On Android
  // a weight of 700 or more makes React Native look for `<family>_bold.ttf`,
  // and without it the text falls back to the system face (seen on build 24).
  it("asks every face for weight 400: the file carries the weight", () => {
    for (const [name, style] of Object.entries(typography)) {
      const family = style.fontFamily as string;
      expect([name, Object.values(fonts)]).toEqual([name, expect.arrayContaining([family])]);
      expect([name, style.fontWeight]).toEqual([name, "400"]);
    }
    expect(Object.values(FACE_WEIGHT)).toEqual(["400", "400", "400"]);
  });

  it("puts numbers, buttons and titles in Lilita One and words in Nunito", () => {
    expect(typography.scoreMobile.fontFamily).toBe(LILITA);
    expect(typography.numericValue.fontFamily).toBe(LILITA);
    expect(typography.timerMono.fontFamily).toBe(LILITA);
    expect(typography.buttonText.fontFamily).toBe(LILITA);
    expect(typography.title.fontFamily).toBe(LILITA);
    expect(typography.body.fontFamily).toBe("Nunito_700Bold");
    expect(typography.labelCaps.fontFamily).toBe("Nunito_800ExtraBold");
  });

  it("drops a solid shadow under the score and titles that Android draws", () => {
    for (const style of [typography.scoreMobile, typography.title]) {
      expect(style.textShadowColor).toBe("#1A2270");
      expect(style.textShadowOffset).toEqual({ width: 0, height: 3 });
      expect(style.textShadowRadius).toBeGreaterThan(0);
    }
    const quiet: TextStyle[] = [typography.labelCaps, typography.body];
    for (const style of quiet) {
      expect(style.textShadowRadius ?? 0).toBe(0);
    }
  });

  it("does not ask for fixed-width digits the face does not have", () => {
    const styles: TextStyle[] = Object.values(typography);
    for (const style of styles) {
      expect(style.fontVariant ?? []).not.toContain("tabular-nums");
    }
  });
});

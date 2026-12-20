// Import individual faces rather than the package barrels. The generated
// barrels statically require every weight/style (and the package aggregate also
// pulls Material Symbols), so Metro otherwise packages dozens of unused fonts.
import { LilitaOne_400Regular } from "@expo-google-fonts/lilita-one/400Regular";
import { Nunito_700Bold } from "@expo-google-fonts/nunito/700Bold";
import { Nunito_800ExtraBold } from "@expo-google-fonts/nunito/800ExtraBold";
import { useFonts } from "expo-font";

/** The same faces are built into the Android app (`expo-font` in app.config.ts),
 *  where they are ready for the first screen and this call has nothing to do.
 *
 *  Loads the approved "Candy" faces (Lilita One + Nunito, both SIL OFL — see
 *  assets/licenses). Returns whether they have loaded. The caller renders
 *  immediately regardless: until a face loads, or if loading fails, React
 *  Native draws the system fallback for that family name, so startup is never
 *  blocked (docs/STYLE_GUIDE.md typography). The font family strings live in
 *  src/ui/theme (`fonts`) so nothing but this module imports the binaries. */
export function useAppFonts(): boolean {
  const [loaded] = useFonts({
    LilitaOne_400Regular,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });
  return loaded;
}

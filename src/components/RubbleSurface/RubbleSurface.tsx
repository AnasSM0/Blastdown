import { View } from "react-native";

import { RUBBLE_SPRITE } from "../../ui/blockSprites";
import { cellRadius } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";
import { BlockPicture } from "../BlockSurface";

type RubbleSurfaceProps = {
  /** Square edge length in px. */
  size: number;
  testID?: string;
};

/** What a blast leaves behind: the same block with its light gone, as a picture
 *  over solid stone. The tile is rounded but never clips (no `overflow:
 *  hidden`): rubble appears on the turns the board shakes, and Android draws a
 *  rounded, clipped view inside a moving parent black (docs/DECISIONS.md
 *  2026-07-22). */
export function RubbleSurface({ size, testID }: RubbleSurfaceProps) {
  const theme = useTheme();
  return (
    <View
      pointerEvents="none"
      testID={testID}
      style={{
        width: size,
        height: size,
        borderRadius: cellRadius(size),
        backgroundColor: theme.rubbleFill,
      }}
    >
      <BlockPicture source={RUBBLE_SPRITE} testID={testID ? `${testID}-picture` : undefined} />
    </View>
  );
}

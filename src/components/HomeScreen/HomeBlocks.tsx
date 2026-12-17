import { View } from "react-native";

import { useTheme } from "../../ui/ThemeProvider";
import { blockColor } from "../../ui/themes";
import { blockSprite } from "../../ui/blockSprites";
import { blockSurface } from "../../ui/blockSurface";
import { BlockSurface } from "../BlockSurface";
import type { PieceColorId } from "../../config/balance";

const GAP = 2;

/** Three pieces resting against each other: the game, said in pictures. */
const BLOCKS: readonly (readonly [row: number, column: number, colorId: PieceColorId])[] = [
  [0, 1, "cyan"],
  [0, 2, "cyan"],
  [1, 0, "pink"],
  [1, 1, "cyan"],
  [1, 2, "amber"],
  [1, 3, "amber"],
  [2, 0, "pink"],
  [2, 1, "pink"],
  [2, 2, "purple"],
  [2, 3, "green"],
];

/** Decoration on the home screen. `size` is the edge of one block. */
export function HomeBlocks({ size }: { size: number }) {
  const theme = useTheme();
  const pitch = size + GAP;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: 4 * pitch - GAP, height: 3 * pitch - GAP }}
      testID="home-blocks"
    >
      {BLOCKS.map(([row, column, colorId]) => (
        <View
          key={`${row}-${column}`}
          style={{ position: "absolute", top: row * pitch, left: column * pitch }}
        >
          <BlockSurface
            size={size}
            surface={blockSurface(theme, blockColor(theme, colorId), "normal")}
            sprite={blockSprite(colorId)}
          />
        </View>
      ))}
    </View>
  );
}

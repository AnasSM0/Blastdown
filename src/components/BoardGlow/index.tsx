import { StyleSheet, View } from "react-native";

import { useTheme } from "../../ui/ThemeProvider";

/** How far the glow reaches past the board's sides and its top and bottom. */
const REACH_SIDE = 30;
const REACH_END = 46;

/** Soft light behind the board, so the dark well stands out from the blue
 *  around it (Bright dusk). Place it first inside the board's wrapper. It is a
 *  view of its own that never moves and never takes a touch: the board above it
 *  carries transforms. */
export function BoardGlow() {
  const { boardGlow } = useTheme();
  return (
    <View
      pointerEvents="none"
      testID="board-glow"
      style={[
        styles.glow,
        {
          experimental_backgroundImage: `radial-gradient(closest-side, ${boardGlow}, transparent)`,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  glow: {
    position: "absolute",
    top: -REACH_END,
    bottom: -REACH_END,
    left: -REACH_SIDE,
    right: -REACH_SIDE,
  },
});

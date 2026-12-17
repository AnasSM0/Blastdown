import { StyleSheet, View } from "react-native";

import { useTheme } from "../../ui/ThemeProvider";

/** The warm dark surface behind every screen: one view, one vertical gradient,
 *  over a solid fill in case the gradient is not drawn. It never moves and never
 *  takes a touch, so nothing competes with the board. */
export function ReactorBackground() {
  const { base, glow } = useTheme().background;
  return (
    <View
      pointerEvents="none"
      testID="reactor-background"
      style={[
        styles.fill,
        {
          backgroundColor: base,
          experimental_backgroundImage: `linear-gradient(180deg, ${base}, ${glow})`,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});

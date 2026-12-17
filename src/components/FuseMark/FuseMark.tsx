import { StyleSheet, Text, View } from "react-native";

import { fonts } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";

const MIN_SIZE = 16;
const MAX_SIZE = 24;
const CELL_RATIO = 0.62;

/** The countdown a fuse piece will start with, drawn on its numbered cell before
 *  it is placed. It matches the calm timer badge on the board, so the player
 *  sees the same mark before and after the drop. Static and decorative: the
 *  piece's own label speaks the fuse. */
export function FuseMark({ cellSize, countdown }: { cellSize: number; countdown: number }) {
  const theme = useTheme();
  const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, cellSize * CELL_RATIO));
  return (
    <View
      pointerEvents="none"
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.appBackground,
          borderColor: theme.timerNormal,
        },
      ]}
      testID="fuse-mark"
    >
      <Text
        style={[styles.digit, { color: theme.timerNormal, fontSize: Math.round(size * 0.58) }]}
        allowFontScaling={false}
        numberOfLines={1}
      >
        {countdown}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  digit: {
    fontFamily: fonts.monoBold,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
});

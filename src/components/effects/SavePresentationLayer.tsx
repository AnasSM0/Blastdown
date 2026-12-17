import { useEffect, useState } from "react";
import { Animated, StyleSheet } from "react-native";

import { SAVE_MS } from "../../ui/effects/eventEffects";

type Props = {
  /** Top-left corner of every cell of the saved piece, in px. */
  cells: readonly { left: number; top: number }[];
  cellSize: number;
  centerX: number;
  centerY: number;
  color: string;
};

const RING_CELLS = 6;

/** The biggest moment in the game: a fuse cleared on its last turn. The saved
 *  piece glows once and one ring spreads from it. One rise and one fall, never a
 *  flash. Reduced motion uses the still ring of an ordinary defuse instead. */
export function SavePresentationLayer({ cells, cellSize, centerX, centerY, color }: Props) {
  const [elapsed] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(elapsed, {
      toValue: SAVE_MS,
      duration: SAVE_MS,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [elapsed]);

  const riseAndFall = (peakAtMs: number, peak: number) =>
    elapsed.interpolate({
      inputRange: [0, peakAtMs, SAVE_MS],
      outputRange: [0, peak, 0],
      extrapolate: "clamp",
    });
  const ringSize = cellSize * RING_CELLS;
  const glow = riseAndFall(110, 0.95);

  return (
    <>
      {cells.map(({ left, top }) => (
        <Animated.View
          key={`${left}-${top}`}
          pointerEvents="none"
          testID="save-glow"
          style={[
            styles.glow,
            { left, top, width: cellSize, height: cellSize, backgroundColor: color, opacity: glow },
          ]}
        />
      ))}
      <Animated.View
        pointerEvents="none"
        testID="save-ring"
        style={[
          styles.ring,
          {
            left: centerX - ringSize / 2,
            top: centerY - ringSize / 2,
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize / 2,
            borderColor: color,
            opacity: riseAndFall(120, 0.95),
            transform: [
              {
                scale: elapsed.interpolate({
                  inputRange: [0, SAVE_MS * 0.4, SAVE_MS],
                  outputRange: [0.2, 0.75, 1],
                  extrapolate: "clamp",
                }),
              },
            ],
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  glow: {
    position: "absolute",
    borderRadius: 3,
  },
  ring: {
    position: "absolute",
    borderWidth: 5,
  },
});

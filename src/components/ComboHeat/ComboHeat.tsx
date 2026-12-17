import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import { HEAT_COLORS } from "../../ui/effects/candy";
import { radius } from "../../ui/theme";

type ComboHeatProps = { combo: number; reducedMotion: boolean };

const FIRST_COMBO = 2;
const HOTTEST_COMBO = HEAT_COLORS.length - 1;
/** How far each ring reaches past the board, and how strong it is. */
const RINGS = [
  { grow: 9, alpha: 0.1, width: 5 },
  { grow: 6, alpha: 0.16, width: 5 },
  { grow: 3, alpha: 0.3, width: 5 },
  // The board's own edge takes the colour too.
  { grow: 0, alpha: 1, width: 2 },
];
const FADE_MS = 250;
const HALF_BEAT_MS = 820;
const BEAT_LOW = 0.88;

/** A glow around the board while a combo lasts, warmer with every step. Lies
 *  inside the frame that moves the board, so it moves along. */
export function ComboHeat({ combo, reducedMotion }: ComboHeatProps) {
  const hot = combo >= FIRST_COMBO && !reducedMotion;
  const level = hot ? Math.min(combo, HOTTEST_COMBO) : 0;
  // The last level stays while the glow fades, so it goes out in its own colour.
  const [shown, setShown] = useState(level);
  if (level > 0 && level !== shown) {
    setShown(level);
  }
  const [strength] = useState(() => new Animated.Value(0));
  const [beat] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const animation = Animated.timing(strength, {
      toValue: level / HOTTEST_COMBO,
      duration: FADE_MS,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && level === 0) {
        setShown(0);
      }
    });
    return () => animation.stop();
  }, [level, strength]);

  useEffect(() => {
    if (!hot) {
      return;
    }
    const swing = (toValue: number) =>
      Animated.timing(beat, {
        toValue,
        duration: HALF_BEAT_MS,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      });
    const animation = Animated.loop(Animated.sequence([swing(BEAT_LOW), swing(1)]));
    animation.start();
    return () => animation.stop();
  }, [beat, hot]);

  if (shown === 0 || reducedMotion) {
    return null;
  }
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity: Animated.multiply(strength, beat) }]}
      testID="combo-heat"
    >
      {RINGS.map(({ grow, alpha, width }) => (
        <View
          key={grow}
          style={{
            position: "absolute",
            top: -grow,
            right: -grow,
            bottom: -grow,
            left: -grow,
            borderRadius: radius.board + grow,
            borderWidth: width,
            borderColor: HEAT_COLORS[shown],
            opacity: alpha,
          }}
          testID="combo-heat-ring"
        />
      ))}
    </Animated.View>
  );
}

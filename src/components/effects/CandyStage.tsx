import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { CandyStageNative } from "../../../modules/candy-stage";
import { encodeScene, type CandyScene } from "../../ui/effects/candy";

/** Whether this build has the native stage. Without it the older layers draw. */
export const HAS_CANDY_STAGE = CandyStageNative !== null;

type CandyStageProps = {
  scene: CandyScene | null;
  session: number;
  /** How many moves this run has taken back. A change stops every scene. */
  cut: number;
  /** Cells that would clear if the held piece were let go now. */
  ready: readonly number[];
};

/** Lies over the whole game screen, so points can fly from the board to the
 *  score. Never takes a touch. */
export function CandyStage({ scene, session, cut, ready }: CandyStageProps) {
  const encoded = useMemo(() => (scene ? encodeScene(scene) : null), [scene]);
  if (!CandyStageNative) {
    return null;
  }
  const words = scene?.words.map((word) => word.lines.map((line) => line.text).join(" "));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <CandyStageNative
        scene={encoded}
        session={session}
        cut={cut}
        ready={ready}
        style={StyleSheet.absoluteFill}
      />
      {/* The stage paints its words, so a screen reader gets them from here. */}
      <Text accessibilityLiveRegion="polite" style={styles.spoken} testID="candy-words">
        {words?.join(". ") ?? ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  spoken: {
    position: "absolute",
    width: 1,
    height: 1,
    color: "transparent",
  },
});

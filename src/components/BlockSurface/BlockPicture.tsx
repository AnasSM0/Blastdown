import { Image, StyleSheet, type ImageSourcePropType } from "react-native";

/** A block picture stretched over its cell. Android fades pictures in by
 *  default, which would make a placed block flicker, so the fade is off. */
export function BlockPicture({ source, testID }: { source: ImageSourcePropType; testID?: string }) {
  return (
    <Image
      source={source}
      fadeDuration={0}
      resizeMode="stretch"
      style={styles.picture}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  // No corner radius here: the picture has its own rounded, see-through corners,
  // and a clipped rounded view inside a moving parent draws black on Android.
  picture: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
  },
});

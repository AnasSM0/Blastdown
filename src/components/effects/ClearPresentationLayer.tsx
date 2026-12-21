import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import type { CellPosition } from "../../domain/placement";
import {
  CLEAR_STEP_CAP_MS,
  CLEAR_STEP_MS,
  spreadPick,
  type ClearPresentation,
  type ClearShard,
} from "../../ui/effects/eventEffects";
import { BOARD_CONTENT_INSET } from "../../ui/boardGeometry";
import { spacing } from "../../ui/theme";
import { useTheme } from "../../ui/ThemeProvider";
import { blockColor } from "../../ui/themes";
import { motionKey } from "../../ui/motionKey";

type Props = {
  clear: ClearPresentation;
  cellSize: number;
  color: string;
  reducedMotion: boolean;
  /** Room left in the board's particle budget after explosion debris. */
  shardLimit: number;
};

/** How far a shard drops while it flies, in cells. */
const SHARD_FALL_CELLS = 0.4;

function key(cell: CellPosition): string {
  return `${cell.row},${cell.column}`;
}

function withAlpha(color: string, alpha: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : color;
}

function releaseDelay(clear: ClearPresentation, cell: CellPosition): number {
  const rowDelay = clear.rows.includes(cell.row) ? cell.column * CLEAR_STEP_MS : Infinity;
  const columnDelay = clear.columns.includes(cell.column) ? cell.row * CLEAR_STEP_MS : Infinity;
  return Math.min(Math.min(rowDelay, columnDelay), CLEAR_STEP_CAP_MS);
}

function ClearCell({
  cell,
  clear,
  elapsed,
  intersection,
  left,
  top,
  size,
  color,
  reducedMotion,
}: {
  cell: CellPosition;
  clear: ClearPresentation;
  elapsed: Animated.Value;
  intersection: boolean;
  left: number;
  top: number;
  size: number;
  color: string;
  reducedMotion: boolean;
}) {
  const delay = reducedMotion ? 0 : releaseDelay(clear, cell);
  const releaseStart = clear.timing.releaseStartMs + delay;
  const releasePeak = Math.min(1, 0.58 + clear.bloomIntensity * 0.3 + (intersection ? 0.12 : 0));
  const peakAt = Math.min(releaseStart + 36, clear.timing.releaseEndMs - 1);
  const opacity = elapsed.interpolate({
    inputRange: [
      clear.timing.impactStartMs,
      clear.timing.impactEndMs,
      releaseStart,
      peakAt,
      clear.timing.releaseEndMs,
    ],
    outputRange: [releasePeak * 0.92, 0, 0, releasePeak, 0],
    extrapolate: "clamp",
  });
  const scale = elapsed.interpolate({
    inputRange: [
      clear.timing.impactStartMs,
      clear.timing.impactEndMs,
      releaseStart,
      clear.timing.releaseEndMs,
    ],
    outputRange: [0.96, 1, 1, 0.82],
    extrapolate: "clamp",
  });

  return (
    <Animated.View
      key={motionKey(reducedMotion)}
      pointerEvents="none"
      testID={`clear-flash-${cell.row}-${cell.column}`}
      accessibilityHint={intersection ? "Row and column intersection" : undefined}
      style={[
        styles.cell,
        {
          left,
          top,
          width: size,
          height: size,
          backgroundColor: withAlpha(color, intersection ? "F2" : "D9"),
          borderColor: withAlpha("#FFFFFF", intersection ? "F2" : "B8"),
          opacity,
        },
        reducedMotion ? null : { transform: [{ scale }] },
      ]}
    />
  );
}

/** A broken-off piece: out fast, then slower while it drops, shrinks and fades.
 *  It starts when the impact flash over its cell fades, because the board has
 *  already removed the block by then. */
function Shard({
  shard,
  clear,
  elapsed,
  cellSize,
  color,
}: {
  shard: ClearShard;
  clear: ClearPresentation;
  elapsed: Animated.Value;
  cellSize: number;
  color: string;
}) {
  const pitch = cellSize + spacing.gridGutter;
  const size = cellSize * shard.sizeRatio;
  const start = clear.timing.sweepStartMs + shard.delayMs;
  const end = clear.timing.recoveryEndMs;
  const at = (part: number) => start + (end - start) * part;
  const flight = [start, at(0.35), at(0.7), end];
  const along = (value: (progress: number) => number) =>
    elapsed.interpolate({
      inputRange: flight,
      outputRange: [value(0), value(0.62), value(0.9), value(1)],
      extrapolate: "clamp",
    });
  const reach = shard.distanceCells * pitch;
  const fall = SHARD_FALL_CELLS * pitch;

  return (
    <Animated.View
      pointerEvents="none"
      testID="clear-shard"
      style={[
        styles.shard,
        {
          left: BOARD_CONTENT_INSET + shard.cell.column * pitch + (cellSize - size) / 2,
          top: BOARD_CONTENT_INSET + shard.cell.row * pitch + (cellSize - size) / 2,
          width: size,
          height: size,
          backgroundColor: color,
          opacity: elapsed.interpolate({
            inputRange: [start - 1, start, at(0.6), end],
            outputRange: [0, 1, 1, 0],
            extrapolate: "clamp",
          }),
          transform: [
            { translateX: along((progress) => Math.cos(shard.angle) * reach * progress) },
            {
              translateY: along(
                (progress) => Math.sin(shard.angle) * reach * progress + fall * progress ** 4,
              ),
            },
            {
              rotate: elapsed.interpolate({
                inputRange: [start, end],
                outputRange: ["0deg", `${Math.cos(shard.angle) < 0 ? -140 : 140}deg`],
                extrapolate: "clamp",
              }),
            },
            { scale: along((progress) => 1 - 0.55 * progress ** 3) },
          ],
        },
      ]}
    />
  );
}

function Lane({
  orientation,
  index,
  clear,
  elapsed,
  cellSize,
  color,
  reducedMotion,
}: {
  orientation: "row" | "column";
  index: number;
  clear: ClearPresentation;
  elapsed: Animated.Value;
  cellSize: number;
  color: string;
  reducedMotion: boolean;
}) {
  const pitch = cellSize + spacing.gridGutter;
  const span = cellSize * 8 + spacing.gridGutter * 7;
  const row = orientation === "row";
  const laneStyle = {
    left: row ? BOARD_CONTENT_INSET : BOARD_CONTENT_INSET + index * pitch,
    top: row ? BOARD_CONTENT_INSET + index * pitch : BOARD_CONTENT_INSET,
    width: row ? span : cellSize,
    height: row ? cellSize : span,
  };
  const glowOpacity = elapsed.interpolate({
    inputRange: [0, clear.timing.sweepEndMs, clear.timing.recoveryEndMs],
    outputRange: [clear.bloomIntensity * 0.2, clear.bloomIntensity * 0.14, 0],
    extrapolate: "clamp",
  });
  const streakLength = cellSize * 2.4;
  const sweepOpacity = elapsed.interpolate({
    inputRange: [
      clear.timing.sweepStartMs,
      (clear.timing.sweepStartMs + clear.timing.sweepEndMs) / 2,
      clear.timing.sweepEndMs,
    ],
    outputRange: [0, Math.min(1, 0.62 + clear.bloomIntensity * 0.3), 0],
    extrapolate: "clamp",
  });
  const travel = elapsed.interpolate({
    inputRange: [clear.timing.sweepStartMs, clear.timing.sweepEndMs],
    outputRange: [-streakLength, span + streakLength],
    extrapolate: "clamp",
  });

  return (
    <View
      pointerEvents="none"
      testID={`clear-lane-${orientation}-${index}`}
      style={[styles.lane, laneStyle]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: withAlpha(color, "8F"),
            borderColor: withAlpha("#FFFFFF", "73"),
            opacity: glowOpacity,
          },
          styles.laneGlow,
        ]}
      />
      {reducedMotion ? null : (
        <Animated.View
          pointerEvents="none"
          testID={`clear-sweep-${orientation}-${index}`}
          style={[
            styles.streak,
            row
              ? {
                  width: streakLength,
                  height: cellSize,
                  opacity: sweepOpacity,
                  transform: [{ translateX: travel }],
                }
              : {
                  width: cellSize,
                  height: streakLength,
                  opacity: sweepOpacity,
                  transform: [{ translateY: travel }],
                },
            { backgroundColor: withAlpha("#FFFFFF", "E6") },
          ]}
        />
      )}
    </View>
  );
}

/** One native-driver clock coordinates impact, lane travel, release and
 * recovery for the entire clear. Cells only interpolate that shared value. */
export function ClearPresentationLayer({
  clear,
  cellSize,
  color,
  reducedMotion,
  shardLimit,
}: Props) {
  const theme = useTheme();
  const [elapsed] = useState(() => new Animated.Value(0));

  useEffect(() => {
    elapsed.stopAnimation();
    elapsed.setValue(0);
    const animation = Animated.timing(elapsed, {
      toValue: clear.timing.recoveryEndMs,
      duration: clear.timing.recoveryEndMs,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [clear.timing.recoveryEndMs, elapsed]);

  const pitch = cellSize + spacing.gridGutter;
  const intersections = new Set(clear.intersections.map(key));
  return (
    <>
      {clear.rows.map((row) => (
        <Lane
          key={`row-${row}`}
          orientation="row"
          index={row}
          clear={clear}
          elapsed={elapsed}
          cellSize={cellSize}
          color={color}
          reducedMotion={reducedMotion}
        />
      ))}
      {clear.columns.map((column) => (
        <Lane
          key={`column-${column}`}
          orientation="column"
          index={column}
          clear={clear}
          elapsed={elapsed}
          cellSize={cellSize}
          color={color}
          reducedMotion={reducedMotion}
        />
      ))}
      {clear.cells.map((cell) => (
        <ClearCell
          key={key(cell)}
          cell={cell}
          clear={clear}
          elapsed={elapsed}
          intersection={intersections.has(key(cell))}
          left={BOARD_CONTENT_INSET + cell.column * pitch}
          top={BOARD_CONTENT_INSET + cell.row * pitch}
          size={cellSize}
          color={color}
          reducedMotion={reducedMotion}
        />
      ))}
      {spreadPick(clear.shards, Math.min(shardLimit, clear.shards.length)).map((shard) => (
        <Shard
          key={shard.key}
          shard={shard}
          clear={clear}
          elapsed={elapsed}
          cellSize={cellSize}
          color={shard.colorId === null ? theme.rubbleFacet : blockColor(theme, shard.colorId)}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  lane: {
    position: "absolute",
    overflow: "hidden",
  },
  laneGlow: {
    borderWidth: 1,
  },
  streak: {
    position: "absolute",
    borderRadius: 3,
  },
  cell: {
    position: "absolute",
    borderRadius: 3,
    borderWidth: 1,
  },
  shard: {
    position: "absolute",
    borderRadius: 2,
  },
});

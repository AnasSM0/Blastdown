import { fireEvent, render, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AccessibilityInfo, Text } from "react-native";

import { PressableFeedback } from "../../src/components/PressableFeedback";
import { useReducedMotion } from "../../src/hooks/useReducedMotion";
import {
  createMemoryStorageService,
  type MemoryStorageService,
} from "../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
import { defaultSettings } from "../../src/services/storage/schemas";
import { SettingsProvider, useSettings } from "../../src/state/SettingsProvider";
import { motionKey } from "../../src/ui/motionKey";

/** Guards a Fabric crash first diagnosed on the `phase-6b-production-ads-consent`
 *  branch, where the full analysis lives under
 *  `docs/debug/2026-07-28-fabric-consent-crash/`. The crash is a rendering
 *  defect, not an ads one, so the guards are ported here without the ads code
 *  that happened to surface them.
 *
 *  RN 0.86 re-applies the native animation driver's `transform`/`opacity` over
 *  each React commit for any view the driver has touched, and asserts on the
 *  committed type while doing so:
 *
 *    assert(outputReadableMap.getType(PROP_TRANSFORM) == ReadableType.Array ...)
 *
 *  A committed `transform` that is no longer an Array — which is what React
 *  sends when a previously-set style key is REMOVED — fails that assert and
 *  crashes the app. The nine components that omit `transform` under reduced
 *  motion (rather than animating to identity, which is the Android
 *  hardware-layer black-render trap) produce exactly that removal if the
 *  reduced-motion answer flips after they have already bound a transform.
 *
 *  What jest CANNOT do here is decisive: the assert lives in Kotlin and there is
 *  no Fabric under test, so none of this reproduces the crash. These tests pin
 *  the JS-side precondition only — that the reduced-motion signal never travels
 *  in the unsafe direction. Confirmation was a device rebuild.
 *
 *  This matters to the cinematic renderer for a reason that outlives the bug:
 *  every one of these gated components is scheduled to move inside a Skia
 *  Canvas, where a style prop is not an RN view prop at all and the whole class
 *  of defect stops existing. Until that migration is complete both renderers
 *  ship side by side, so the guards must hold for the RN path throughout. */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const ts = require("typescript") as typeof import("typescript");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require("fs") as typeof import("fs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("path") as typeof import("path");

const ROOT = path.resolve(__dirname, "../..");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) return sourceFiles(full);
    return name.endsWith(".tsx") ? [full] : [];
  });
}

function some(
  node: import("typescript").Node,
  test: (n: import("typescript").Node) => boolean,
): boolean {
  if (test(node)) return true;
  return ts.forEachChild(node, (child) => (some(child, test) ? true : undefined)) ?? false;
}

function hasTransform(node: import("typescript").Node): boolean {
  return some(
    node,
    (n) =>
      (ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) &&
      n.name.getText() === "transform",
  );
}

/** True when `node` holds a choice on reduced motion where one side has a
 *  `transform` and the other does not: the prop shape changes with the setting. */
function hasGatedTransform(node: import("typescript").Node): boolean {
  return some(node, (n) => {
    if (ts.isConditionalExpression(n) && /reduc/i.test(n.condition.getText())) {
      return hasTransform(n.whenTrue) !== hasTransform(n.whenFalse);
    }
    if (
      ts.isBinaryExpression(n) &&
      (n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        n.operatorToken.kind === ts.SyntaxKind.BarBarToken) &&
      /reduc/i.test(n.left.getText())
    ) {
      return hasTransform(n.right);
    }
    return false;
  });
}

function unkeyedGatedElements(files: string[]): string[] {
  const found: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const gatedNames = new Set<string>();
    some(sf, (n) => {
      if (ts.isVariableDeclaration(n) && n.initializer && hasGatedTransform(n.initializer)) {
        gatedNames.add(n.name.getText());
      }
      return false;
    });
    some(sf, (n) => {
      if (!ts.isJsxOpeningElement(n) && !ts.isJsxSelfClosingElement(n)) return false;
      const attrs = n.attributes.properties.filter(ts.isJsxAttribute);
      const style = attrs.find((a) => a.name.getText() === "style");
      if (!style?.initializer) return false;
      const gated =
        hasGatedTransform(style.initializer) ||
        some(style.initializer, (m) => ts.isIdentifier(m) && gatedNames.has(m.text));
      if (!gated) return false;
      const key = attrs.find((a) => a.name.getText() === "key");
      if (!key?.initializer || !key.initializer.getText().includes("motionKey(")) {
        const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
        found.push(`${path.relative(ROOT, file).replace(/\\/g, "/")}:${line + 1}`);
      }
      return false;
    });
  }
  return found;
}

describe("reduced motion is never guessed as 'motion allowed'", () => {
  const settingsKey = "blastdown/settings/v1";

  function settings(storage: MemoryStorageService) {
    return function Wrapper({ children }: { children: ReactNode }) {
      return (
        <StorageServiceProvider service={storage}>
          <SettingsProvider>{children}</SettingsProvider>
        </StorageServiceProvider>
      );
    };
  }

  it("starts reduced, so no transform is bound before the saved setting is known", async () => {
    // Never answers: the startup window, held open.
    const storage = createMemoryStorageService();
    jest.spyOn(storage, "getItem").mockReturnValue(new Promise<string | null>(() => {}));

    const { result } = await renderHook(() => useReducedMotion(), { wrapper: settings(storage) });

    // The unsafe sequence is: report "motion allowed", let the gated components
    // bind a native-driven transform, then report "reduced" and take it away.
    // Reporting reduced first makes that sequence impossible.
    expect(result.current).toBe(true);
  });

  it("only ever ADDS a transform at startup, for a player who wants motion", async () => {
    const seen: boolean[] = [];
    const { result } = await renderHook(
      () => {
        const reduced = useReducedMotion();
        seen.push(reduced);
        return reduced;
      },
      { wrapper: settings(createMemoryStorageService()) },
    );
    await waitFor(() => expect(result.current).toBe(false));

    // true -> false is transform ABSENT -> PRESENT. That direction registers a
    // well-formed Array for a view the driver was not yet animating, which is
    // the case the assert accepts. The reverse is the one that crashes.
    expect(seen[0]).toBe(true);
    expect(seen.indexOf(false)).toBe(seen.lastIndexOf(true) + 1);
  });

  it("settles reduced with no transition at all for a player who switched motion off", async () => {
    const storage = createMemoryStorageService();
    storage.seed(
      settingsKey,
      JSON.stringify({ ...defaultSettings(), reducedMotionOverride: true }),
    );
    const seen: boolean[] = [];
    const { result } = await renderHook(
      () => {
        const reduced = useReducedMotion();
        seen.push(reduced);
        return { reduced, loaded: useSettings().loaded };
      },
      { wrapper: settings(storage) },
    );

    // No flip, so no prop-shape change and nothing for the assert to reject.
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(seen).not.toContain(false);
  });
});

describe("a live reduced-motion change remounts rather than removing a transform", () => {
  it("gives the timer badge a different identity in each motion mode", () => {
    // The launch fix only removes the FIRST flip. A user toggling the setting
    // mid-run — or the OS emitting `reduceMotionChanged` — still moves
    // true <-> false while views are mounted, and TimerBadge is the sharpest
    // case: its pulse is an `Animated.loop`, so during any run with a timed
    // piece the driver is certainly updating that view.
    //
    // The key makes the change a remount. Deleting the view clears its entry
    // from `tagToSynchronousMountProps`, so the replacement is built with the
    // correct prop shape from its first commit and no removal is ever applied
    // to a live tag.
    expect(motionKey(false)).not.toBe(motionKey(true));
  });

  it("keys every element whose transform is conditional on reduced motion", () => {
    // A structural guard rather than a behavioural one: jest has no Fabric, so
    // the assert cannot be reproduced here. What can be pinned is that each
    // element which OMITS `transform` under reduced motion carries the key that
    // turns the change into a remount.
    //
    // It reads the syntax tree of every component, element by element. An
    // earlier version only asked whether each listed file had a motionKey
    // somewhere, so PieceTray passed on its inner slot's key while the refill
    // wrapper around it toggled `opacity` and `transform` unkeyed.
    const offenders = unkeyedGatedElements(sourceFiles(path.join(ROOT, "src")));
    expect(offenders).toEqual([]);
  });

  it("keys the modal appear transition, which also toggles a transform", () => {
    // `useAppearAnimation` returns `{opacity: 1}` under reduced motion and
    // `{opacity, transform: [...]}` otherwise — the same shape toggle, on a
    // native-driven value, applied to pause/defuse/game-over panels.
    //
    // The key comes back FROM the hook rather than being computed by each
    // panel, because the hook resolves the effective reduced-motion value
    // itself: a caller passing `undefined` would key off the wrong input and
    // the style and the key could disagree.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { readFileSync } = require("fs") as { readFileSync: (p: string, e: string) => string };
    for (const file of [
      "src/components/modals/DefuseConfirmCard.tsx",
      "src/components/modals/GameOverOverlay.tsx",
      "src/components/modals/PauseOverlay.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect({ file, keyed: source.includes("key={appear.key}") }).toEqual({ file, keyed: true });
    }
  });
});

describe("press feedback survives unmount mid-animation", () => {
  it("unmounts during a press without throwing", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);

    const view = await render(
      <PressableFeedback testID="control" reducedMotion={false} onPress={() => {}}>
        <Text>press</Text>
      </PressableFeedback>,
    );
    await fireEvent(view.getByTestId("control"), "pressIn");

    // Navigation happens on press, so unmount-mid-animation is the ordinary
    // case rather than the edge one.
    await expect(view.unmount()).resolves.not.toThrow();
  });
});

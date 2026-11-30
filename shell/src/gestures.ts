/**
 * The `gestures` option: lines of `GESTURE COMMAND...`, such as
 * `swipe:4:up overview open`, in the grammar of the SDK's `bindKeys`. A
 * binding runs its shell command once its gesture ends without being canceled.
 */

import {
  bestGesture,
  type GestureBinding,
  gestureTracker,
  grabOf,
  parseGesture,
} from "@domicile-desktop/sdk/gesture-binding";
import type { Gesture } from "@domicile-desktop/sdk/desktop/gestures";

/** A gesture and the command words it runs. */
export type GestureLine = readonly [GestureBinding, readonly string[]];

/**
 * niri's, with the content following the fingers, and a phone's edges: the
 * bottom for the overview, the top for the notifications, a side for the
 * column beyond it.
 */
export const DEFAULT_GESTURES: readonly string[] = [
  "swipe:3:left focus right",
  "swipe:3:right focus left",
  "swipe:3:up workspace down",
  "swipe:3:down workspace up",
  "swipe:4:up overview open",
  "swipe:4:down overview close",
  "pinch:4:inward overview open",
  "pinch:4:outward overview close",
  "pinch:3:outward launcher",
  "edge:left focus left",
  "edge:right focus right",
  "edge:bottom overview",
  "edge:top notifications",
];

/** Each line as a binding, and the lines that are not a gesture and a command. */
export const parseGestures = (lines: readonly string[]): { bindings: GestureLine[]; bad: string[] } => {
  const bindings: GestureLine[] = [];
  const bad: string[] = [];
  for (const line of lines) {
    const [written = "", ...words] = line.trim().split(/\s+/);
    const binding = parsed(written);
    if (binding === undefined || words.length === 0) {
      bad.push(line);
    } else {
      bindings.push([binding, words]);
    }
  }
  return { bindings, bad };
};

// parseGesture throws on a binding written wrong; a bad config line is data.
const parsed = (written: string): GestureBinding | undefined => {
  try {
    return parseGesture(written);
  } catch {
    return undefined;
  }
};

/** What the engine is asked for: each binding's kind and count or side, once. */
export const grabsOf = (bindings: readonly GestureLine[]): string[] => [
  ...new Set(bindings.map(([binding]) => grabOf(binding))),
];

/** Feed each phase in; `run` hears the words of the binding a finished gesture fits best. */
export const gestureRunner = (
  bindings: readonly GestureLine[],
  run: (words: readonly string[]) => void,
): ((gesture: Gesture) => void) => {
  const tracker = gestureTracker();
  return (gesture) => {
    const finished = tracker.feed(gesture);
    const words = finished === undefined ? undefined : bestGesture(bindings, finished);
    if (words !== undefined) {
      run(words);
    }
  };
};

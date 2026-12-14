/**
 * The `gestures` option: lines of `GESTURE COMMAND...`, such as
 * `swipe:4:up overview open`, in the grammar of the SDK's `bindKeys`. A
 * binding runs its shell command once its gesture ends without being canceled,
 * or, for a command that follows the fingers, moves along with it.
 */

import {
  bestGesture,
  type GestureBinding,
  type GestureDirection,
  gestureTracker,
  grabOf,
  parseGesture,
} from "@domicile-desktop/sdk/gesture-binding";
import type { Gesture, GestureKind } from "@domicile-desktop/sdk/desktop/gestures";
import type { Follower } from "@domicile-svelte/windows";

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

// How far a gesture goes before its way is known: a swipe in touchpad units,
// or an edge swipe in the display's pixels, and a pinch in scale.
const LOCK_DISTANCE = 12;
const LOCK_SCALE = 0.04;
/** How far a swipe goes for a whole step, as niri's workspace swipe: in touchpad units, or an edge's pixels. */
export const SWIPE_SPAN = 300;
/** How far a pinch's scale goes for a whole step. */
export const PINCH_SPAN = 0.4;
// The motion this recent sets how fast a gesture was going when it ended.
const VELOCITY_MS = 100;

type Motion = { x: number; y: number; scale: number };

/** The way a gesture went once it went far enough to tell, along one axis. */
export const wayOf = (kind: GestureKind, { x, y, scale }: Motion): GestureDirection | undefined => {
  if (kind === "pinch") {
    return Math.abs(scale - 1) < LOCK_SCALE ? undefined : scale < 1 ? "inward" : "outward";
  }
  if (kind === "hold" || Math.hypot(x, y) < LOCK_DISTANCE) {
    return undefined;
  }
  return Math.abs(x) >= Math.abs(y) ? (x < 0 ? "left" : "right") : y < 0 ? "up" : "down";
};

/** How far a gesture went its way, in whole steps; less than 0 when it came back past its start. */
export const progressOf = (way: GestureDirection, { x, y, scale }: Motion): number => {
  switch (way) {
    case "up":
      return -y / SWIPE_SPAN;
    case "down":
      return y / SWIPE_SPAN;
    case "left":
      return -x / SWIPE_SPAN;
    case "right":
      return x / SWIPE_SPAN;
    case "inward":
      return (1 - scale) / PINCH_SPAN;
    case "outward":
      return (scale - 1) / PINCH_SPAN;
    default:
      return 0;
  }
};

/** Steps per millisecond over the last of `samples`, each `[ms, progress]`. */
export const velocityOf = (samples: readonly (readonly [number, number])[]): number => {
  const last = samples.at(-1);
  const first = last === undefined ? undefined : samples.find(([ms]) => ms >= last[0] - VELOCITY_MS);
  return last === undefined || first === undefined || last[0] === first[0]
    ? 0
    : (last[1] - first[1]) / (last[0] - first[0]);
};

/**
 * Feed each phase in. Once a gesture goes far enough to tell its way, the
 * binding for that way is asked to `follow`; one that follows hears each move
 * and the end. Otherwise `run` hears the words of the binding a finished
 * gesture fits best.
 *
 * A follower always hears its end, exactly once: from the gesture's end, from
 * a new gesture that begins without one, or from `cancel` as its owner stops
 * the runner. A follower left without an end holds the view mid-gesture.
 */
export const gestureRunner = (
  bindings: readonly GestureLine[],
  run: (words: readonly string[]) => void,
  follow: (words: readonly string[]) => Follower | undefined = () => undefined,
  now: () => number = () => performance.now(),
): GestureRunner => {
  const tracker = gestureTracker();
  let motion: Motion = { x: 0, y: 0, scale: 1 };
  let way: GestureDirection | undefined;
  let follower: Follower | undefined;
  let samples: [number, number][] = [];
  const abandon = () => {
    const left = follower;
    follower = undefined;
    left?.end(0, true);
  };
  const feed = (gesture: Gesture) => {
    const finished = tracker.feed(gesture);
    if (gesture.phase === "begin") {
      abandon();
      motion = { x: 0, y: 0, scale: 1 };
      way = undefined;
      samples = [];
    }
    if (gesture.phase !== "end") {
      motion = { x: motion.x + gesture.dx, y: motion.y + gesture.dy, scale: gesture.scale };
      if (way === undefined) {
        way = wayOf(gesture.kind, motion);
        const directions = new Set(way === undefined ? [] : [way]);
        const words =
          way === undefined
            ? undefined
            : bestGesture(bindings, { kind: gesture.kind, fingers: gesture.fingers, directions, edge: gesture.edge });
        follower = words === undefined ? undefined : follow(words);
      }
      if (follower !== undefined && way !== undefined) {
        const progress = progressOf(way, motion);
        const at = now();
        samples = [...samples.filter(([ms]) => ms >= at - VELOCITY_MS * 2), [at, progress]];
        follower.update(progress);
      }
      return;
    }
    if (follower !== undefined) {
      const ending = follower;
      follower = undefined;
      ending.end(velocityOf(samples), gesture.canceled);
      return;
    }
    const words = finished === undefined ? undefined : bestGesture(bindings, finished);
    if (words !== undefined) {
      run(words);
    }
  };
  return Object.assign(feed, { cancel: abandon });
};

/** Feeds a gesture's phases in; `cancel` ends a follower still live. */
export type GestureRunner = ((gesture: Gesture) => void) & { readonly cancel: () => void };

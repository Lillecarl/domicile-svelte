import type { PointerButton } from "@domicile-desktop/sdk/system";

/** A finger on the pad, in CSS pixels and milliseconds. */
export type Finger = { id: number; x: number; y: number; t: number };

export type Touch =
  | ({ kind: "down" } & Finger)
  | ({ kind: "move" } & Finger)
  | ({ kind: "up" } & Finger)
  | { kind: "cancel"; id: number; t: number }
  /** Time passed with no touch, as the timer for {@link deadline} fires. */
  | { kind: "tick"; t: number };

/** What the lent pointer does. */
export type Act =
  | { kind: "move"; dx: number; dy: number }
  | { kind: "press"; button: PointerButton }
  | { kind: "release"; button: PointerButton }
  | { kind: "scroll"; dx: number; dy: number };

export type Feel = {
  /** Pointer pixels per finger pixel at a slow, careful speed. */
  speed: number;
  /** Extra gain per finger pixel per millisecond, so a flick crosses a big screen. */
  acceleration: number;
  /** The most gain a fast finger gets. */
  maxGain: number;
  /** How far a finger may wander and still tap, in CSS pixels. */
  slop: number;
  /** How long a tap may last. */
  tapMs: number;
  /** How long after a tap a second touch may start a drag; the tap's click waits this long. */
  dragGapMs: number;
  /** Scroll pixels per finger pixel of a two-finger drag. */
  scrollSpeed: number;
};

export const FEEL: Feel = {
  speed: 1.5,
  acceleration: 2,
  maxGain: 6,
  slop: 8,
  tapMs: 220,
  dragGapMs: 250,
  scrollSpeed: 1.5,
};

type Down = { start: Finger; at: Finger };

/**
 * Where the pad is between touches:
 * - `idle`: no finger.
 * - `one`: one finger, not yet past the slop; `afterTap` when it landed soon after a tap.
 * - `pointing`: one finger moving the pointer.
 * - `dragging`: a finger moving the pointer with the left button down.
 * - `two`: two fingers, not yet past the slop.
 * - `scrolling`: two fingers scrolling.
 * - `tapped`: a tap whose click waits for the drag gap.
 * - `lifting`: fingers coming up after a gesture; nothing starts until the last lifts.
 */
export type Pad =
  | { kind: "idle" }
  | { kind: "one"; finger: Down; afterTap: boolean }
  | { kind: "pointing"; finger: Down }
  | { kind: "dragging"; finger: Down }
  | { kind: "two"; fingers: [Down, Down]; landed: number }
  | { kind: "scrolling"; fingers: [Down, Down] }
  | { kind: "tapped"; at: Finger }
  | { kind: "lifting"; ids: readonly number[] };

export const IDLE: Pad = { kind: "idle" };

const click = (button: PointerButton): Act[] => [
  { kind: "press", button },
  { kind: "release", button },
];

const wandered = (finger: Down, feel: Feel): boolean =>
  Math.hypot(finger.at.x - finger.start.x, finger.at.y - finger.start.y) > feel.slop;

/** The pointer's motion for a finger's step: faster fingers go further per pixel. */
export const accelerated = (dx: number, dy: number, ms: number, feel: Feel): { dx: number; dy: number } => {
  const velocity = Math.hypot(dx, dy) / Math.max(ms, 1);
  const gain = Math.min(feel.maxGain, feel.speed + feel.acceleration * velocity);
  return { dx: dx * gain, dy: dy * gain };
};

const moved = (finger: Down, to: Finger): Down => ({ start: finger.start, at: to });

const step = (finger: Down, to: Finger, feel: Feel): Act => ({
  kind: "move",
  ...accelerated(to.x - finger.at.x, to.y - finger.at.y, to.t - finger.at.t, feel),
});

const others = (pad: Pad, id: number): number[] => {
  switch (pad.kind) {
    case "one":
    case "pointing":
    case "dragging":
      return pad.finger.at.id === id ? [] : [pad.finger.at.id];
    case "two":
    case "scrolling":
      return pad.fingers.filter((f) => f.at.id !== id).map((f) => f.at.id);
    case "lifting":
      return pad.ids.filter((other) => other !== id);
    default:
      return [];
  }
};

const lifting = (ids: readonly number[]): Pad => (ids.length === 0 ? IDLE : { kind: "lifting", ids });

/** When the pad wants a `tick`, or `undefined` when no time matters. */
export const deadline = (pad: Pad, feel: Feel = FEEL): number | undefined =>
  pad.kind === "tapped" ? pad.at.t + feel.dragGapMs : undefined;

/**
 * The pad after `touch`, and what the pointer does for it. A finger past
 * the slop moves the pointer; a tap clicks once the drag gap passes, and a
 * touch inside the gap that moves drags with the left button held; two
 * fingers tapped together right-click, and dragged together scroll.
 * Fingers past the second, and the first finger's moves after a second
 * landed, do nothing of their own.
 */
export const touched = (pad: Pad, touch: Touch, feel: Feel = FEEL): { pad: Pad; acts: Act[] } => {
  if (touch.kind === "tick") {
    return pad.kind === "tapped" && touch.t >= pad.at.t + feel.dragGapMs
      ? { pad: IDLE, acts: click("left") }
      : { pad, acts: [] };
  }
  if (touch.kind === "cancel") {
    const release: Act[] = pad.kind === "dragging" ? [{ kind: "release", button: "left" }] : [];
    return { pad: lifting(others(pad, touch.id)), acts: release };
  }
  const finger: Finger = { id: touch.id, x: touch.x, y: touch.y, t: touch.t };
  switch (pad.kind) {
    case "idle":
      return touch.kind === "down"
        ? { pad: { kind: "one", finger: { start: finger, at: finger }, afterTap: false }, acts: [] }
        : { pad, acts: [] };
    case "tapped":
      if (touch.kind !== "down") {
        return { pad, acts: [] };
      }
      if (touch.t - pad.at.t <= feel.dragGapMs) {
        return { pad: { kind: "one", finger: { start: finger, at: finger }, afterTap: true }, acts: [] };
      }
      return { pad: { kind: "one", finger: { start: finger, at: finger }, afterTap: false }, acts: click("left") };
    case "one": {
      if (touch.id !== pad.finger.at.id) {
        if (touch.kind !== "down") {
          return { pad, acts: [] };
        }
        const pending: Act[] = pad.afterTap ? click("left") : [];
        return {
          pad: { kind: "two", fingers: [pad.finger, { start: finger, at: finger }], landed: touch.t },
          acts: pending,
        };
      }
      if (touch.kind === "move") {
        const now = moved(pad.finger, finger);
        if (!wandered(now, feel)) {
          return { pad: { ...pad, finger: { start: now.start, at: now.at } }, acts: [] };
        }
        const motion = step(pad.finger, finger, feel);
        return pad.afterTap
          ? { pad: { kind: "dragging", finger: now }, acts: [{ kind: "press", button: "left" }, motion] }
          : { pad: { kind: "pointing", finger: now }, acts: [motion] };
      }
      if (touch.kind === "up") {
        const quick = touch.t - pad.finger.start.t <= feel.tapMs;
        if (pad.afterTap) {
          // A second tap inside the gap: the first's click, then its own.
          return { pad: IDLE, acts: [...click("left"), ...(quick ? click("left") : [])] };
        }
        return quick ? { pad: { kind: "tapped", at: finger }, acts: [] } : { pad: IDLE, acts: [] };
      }
      return { pad, acts: [] };
    }
    case "pointing":
    case "dragging": {
      if (touch.id !== pad.finger.at.id) {
        return touch.kind === "down"
          ? { pad: { kind: "lifting", ids: [pad.finger.at.id, touch.id] }, acts: release(pad) }
          : { pad, acts: [] };
      }
      if (touch.kind === "move") {
        return { pad: { ...pad, finger: moved(pad.finger, finger) }, acts: [step(pad.finger, finger, feel)] };
      }
      if (touch.kind === "up") {
        return { pad: IDLE, acts: release(pad) };
      }
      return { pad, acts: [] };
    }
    case "two": {
      const index = pad.fingers.findIndex((f) => f.at.id === touch.id);
      if (index === -1) {
        return touch.kind === "down"
          ? { pad: lifting([...pad.fingers.map((f) => f.at.id), touch.id]), acts: [] }
          : { pad, acts: [] };
      }
      if (touch.kind === "move") {
        const fingers = replaced(pad.fingers, index, moved(pad.fingers[index], finger));
        return fingers.some((f) => wandered(f, feel))
          ? { pad: { kind: "scrolling", fingers }, acts: [] }
          : { pad: { ...pad, fingers }, acts: [] };
      }
      if (touch.kind === "up") {
        const quick = touch.t - pad.landed <= feel.tapMs;
        return { pad: lifting(others(pad, touch.id)), acts: quick ? click("right") : [] };
      }
      return { pad, acts: [] };
    }
    case "scrolling": {
      const index = pad.fingers.findIndex((f) => f.at.id === touch.id);
      if (index === -1) {
        return touch.kind === "down"
          ? { pad: lifting([...pad.fingers.map((f) => f.at.id), touch.id]), acts: [] }
          : { pad, acts: [] };
      }
      if (touch.kind === "move") {
        const before = pad.fingers[index].at;
        const fingers = replaced(pad.fingers, index, moved(pad.fingers[index], finger));
        // Content follows the fingers, as on a phone: fingers going up scroll down. Each finger
        // carries half, so two moving together scroll by their shared distance.
        const scroll: Act = {
          kind: "scroll",
          dx: (-(finger.x - before.x) * feel.scrollSpeed) / 2,
          dy: (-(finger.y - before.y) * feel.scrollSpeed) / 2,
        };
        return { pad: { kind: "scrolling", fingers }, acts: scroll.dx === 0 && scroll.dy === 0 ? [] : [scroll] };
      }
      if (touch.kind === "up") {
        return { pad: lifting(others(pad, touch.id)), acts: [] };
      }
      return { pad, acts: [] };
    }
    case "lifting":
      if (touch.kind === "up") {
        return { pad: lifting(others(pad, touch.id)), acts: [] };
      }
      return touch.kind === "down"
        ? { pad: { kind: "lifting", ids: [...pad.ids, touch.id] }, acts: [] }
        : { pad, acts: [] };
  }
};

const release = (pad: Pad): Act[] => (pad.kind === "dragging" ? [{ kind: "release", button: "left" }] : []);

const replaced = (fingers: [Down, Down], index: number, finger: Down): [Down, Down] =>
  index === 0 ? [finger, fingers[1]] : [fingers[0], finger];

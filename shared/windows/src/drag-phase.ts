/**
 * The pointer's hold on a window, as one phase. Each phase remembers where its
 * press began, so a release ends the gesture that pressed and never the mode
 * the shell happens to be in at release.
 */

import type { Drop, Size } from "./overview";

export type Point = { x: number; y: number };
/** Where a window goes: beside another, parked, or into an empty workspace by its id. */
export type Target = Drop | "park" | number;
/** Where a press began: in the overview, or outside it with Meta held. */
export type Origin = "overview" | "meta";

export type Phase =
  | { kind: "idle" }
  /** `key` is undefined for a press on no window. */
  | { kind: "pressed"; origin: Origin; key: string | undefined; from: Point }
  /** `free` is a float outside the overview: it goes where it is let go, with no target. */
  | { kind: "dragging"; origin: Origin; key: string; from: Point; by: Point; free: boolean; target: Target | undefined }
  | { kind: "sizing"; key: string; from: Point; size: Size; moved: Point }
  /** Let go on a target; the window stays where it was dragged until the drop lands. */
  | { kind: "dropping"; key: string; from: Point; by: Point; target: Target };

export const IDLE: Phase = { kind: "idle" };

/** How far the pointer moves, on screen, before a press becomes a drag. */
export const DRAG_AFTER = 8;

export type Look = {
  /** How small the overview draws the windows. */
  zoom: number;
  isFloating: (key: string) => boolean;
  /** Whether a window has a box to drag: tiled, or parked in the overview. */
  isPlaced: (key: string) => boolean;
  targetAt: (key: string, at: Point) => Target | undefined;
};

/** What a release asks the host to do. */
export type Effect =
  | { kind: "none" }
  | { kind: "drop"; key: string; target: Target }
  | { kind: "place"; key: string; by: Point }
  | { kind: "bring"; key: string }
  | { kind: "focus"; key: string }
  | { kind: "leave" };

const NONE: Effect = { kind: "none" };

const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });

/** A press starts a new hold; a drop still landing keeps landing on its own. */
export const pressed = (origin: Origin, key: string | undefined, from: Point): Phase => ({
  kind: "pressed",
  origin,
  key,
  from,
});

export const sized = (key: string, from: Point, size: Size, moved: Point): Phase => ({
  kind: "sizing",
  key,
  from,
  size,
  moved,
});

export function moved(phase: Phase, at: Point, look: Look): Phase {
  if (phase.kind === "dragging") {
    return { ...phase, by: minus(at, phase.from), target: phase.free ? undefined : look.targetAt(phase.key, at) };
  }
  if (phase.kind !== "pressed" || phase.key === undefined) {
    return phase;
  }
  const { origin, key, from } = phase;
  const by = minus(at, from);
  if (Math.hypot(by.x, by.y) * (origin === "overview" ? look.zoom : 1) < DRAG_AFTER) {
    return phase;
  }
  const free = origin === "meta" && look.isFloating(key);
  if (!free && !look.isPlaced(key)) {
    return phase;
  }
  return { kind: "dragging", origin, key, from, by, free, target: free ? undefined : look.targetAt(key, at) };
}

const originOf = (phase: Phase): Origin | undefined =>
  phase.kind === "pressed" || phase.kind === "dragging" ? phase.origin : phase.kind === "sizing" ? "meta" : undefined;

/** A release where `origin`'s handler hears it; a release of another origin's hold changes nothing. */
export function released(phase: Phase, origin: Origin): [Phase, Effect] {
  if (originOf(phase) !== origin) {
    return [phase, NONE];
  }
  if (phase.kind === "dragging") {
    const { key, from, by, target } = phase;
    if (phase.free) {
      return [IDLE, { kind: "place", key, by }];
    }
    return target === undefined
      ? [IDLE, NONE]
      : [
          { kind: "dropping", key, from, by, target },
          { kind: "drop", key, target },
        ];
  }
  if (phase.kind === "pressed") {
    const { key } = phase;
    if (origin === "overview") {
      return [IDLE, key === undefined ? { kind: "leave" } : { kind: "bring", key }];
    }
    return [IDLE, key === undefined ? NONE : { kind: "focus", key }];
  }
  return [IDLE, NONE];
}

/** The pointer lost where `origin`'s handler hears it. */
export const cancelled = (phase: Phase, origin: Origin): Phase => (originOf(phase) === origin ? IDLE : phase);

/** The overview opened or closed: every hold ends, as its geometry is gone; a drop still lands. */
export const switched = (phase: Phase): Phase => (phase.kind === "dropping" ? phase : IDLE);

/** A drop landed: it ends only the phase it started. */
export const landed = (phase: Phase, drop: Phase): Phase => (phase === drop ? IDLE : phase);

/** The window drawn off its place, and by how much. */
export const shifted = (phase: Phase): { key: string; by: Point } | undefined =>
  phase.kind === "dragging" || phase.kind === "dropping" ? { key: phase.key, by: phase.by } : undefined;

/** Where the window drawn off its place would go. */
export const aimed = (phase: Phase): Target | undefined =>
  phase.kind === "dragging" || phase.kind === "dropping" ? phase.target : undefined;

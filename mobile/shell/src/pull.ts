// A finger pulling a sheet or a card: up on home and the notification center,
// down on the app drawer, sideways on a notification. Pure steps; swipe.ts
// feeds them pointer events.

/**
 * Which way a pull goes, as the finger moves: up and down along the vertical
 * axis, sideways either way along the horizontal one.
 */
export type Toward = "up" | "down" | "sideways";

/** A pointer position, in CSS pixels. */
export type At = { readonly x: number; readonly y: number };

/** The coordinate a pull `toward` follows, and the one across it. */
export const alongOf = (at: At, toward: Toward): [along: number, across: number] =>
  toward === "sideways" ? [at.x, at.y] : [at.y, at.x];

/**
 * A finger on a sheet: where it went down and last was along the pull's
 * axis, where it went down across it, when it last moved, how fast it moved
 * then (CSS pixels a millisecond, down- or right-positive), whether it pulls
 * yet, and whether it went across first and so never pulls.
 */
export type PullDrag = {
  readonly start: number;
  readonly startAcross: number;
  readonly last: number;
  readonly lastT: number;
  readonly speed: number;
  readonly pulling: boolean;
  readonly refused: boolean;
};

/** How far, in CSS pixels, a finger moves before it pulls rather than taps. */
export const PULL_SLOP = 12;

/**
 * A step of a pull, as an edge gesture sends: `dy` is the move along the
 * pull's axis, down- or right-positive. An end from a finger says how fast it
 * left, as `speed`.
 */
export type Pull = {
  readonly phase: "begin" | "update" | "end";
  readonly dy: number;
  readonly canceled: boolean;
  readonly speed?: number;
};

/** A finger still this long before it lifts lets go without a fling. */
export const FLING_STALE_MS = 100;

/** A finger leaving this fast (CSS pixels a millisecond) or faster flings what it pulls. */
export const FLING_SPEED = 0.5;

export const pressedAt = (along: number, across: number, t: number): PullDrag => ({
  start: along,
  startAcross: across,
  last: along,
  lastT: t,
  speed: 0,
  pulling: false,
  refused: false,
});

// Half the newest move's speed, half the speed before: one jittery event does not decide a fling.
const sped = (drag: PullDrag, along: number, t: number): number =>
  t > drag.lastT ? ((along - drag.last) / (t - drag.lastT) + drag.speed) / 2 : drag.speed;

/**
 * The finger moved to `along`, `across`. Past PULL_SLOP `toward` it begins to
 * pull, and each move after, either way, pulls by what it moved since the
 * last. A finger that first goes PULL_SLOP across, and further across than
 * along, is a gesture on the other axis: it never pulls.
 */
export const pullDragged = (
  drag: PullDrag,
  along: number,
  across: number,
  t: number,
  toward: Toward,
): [PullDrag, Pull[]] => {
  if (drag.refused) {
    return [drag, []];
  }
  const speed = sped(drag, along, t);
  if (drag.pulling) {
    return [{ ...drag, last: along, lastT: t, speed }, [{ phase: "update", dy: along - drag.last, canceled: false }]];
  }
  const delta = along - drag.start;
  const crossed = Math.abs(across - drag.startAcross);
  if (crossed >= PULL_SLOP && crossed > Math.abs(delta)) {
    return [{ ...drag, refused: true }, []];
  }
  const moved = toward === "up" ? -delta : toward === "down" ? delta : Math.abs(delta);
  if (moved < PULL_SLOP) {
    return [{ ...drag, last: along, lastT: t, speed }, []];
  }
  return [
    { ...drag, last: along, lastT: t, speed, pulling: true },
    [
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: delta, canceled: false },
    ],
  ];
};

/** The finger lifted at `t`, or the page took it: a pull that began ends. */
export const pullLifted = (drag: PullDrag, canceled: boolean, t: number): Pull[] =>
  drag.pulling ? [{ phase: "end", dy: 0, canceled, speed: t - drag.lastT > FLING_STALE_MS ? 0 : drag.speed }] : [];

/** How far across its width, as a share, a card goes before a lift clears it. */
export const SLIDE_CLEAR = 0.35;

/**
 * A card slid `offset` pixels sideways, `width` wide, let go at `end`: true
 * if it clears. A fling clears it toward the side it flies, once it is moved
 * that way at all; a slow lift clears it once past SLIDE_CLEAR of its width.
 */
export const slidOff = (offset: number, width: number, end: Pull): boolean => {
  if (end.canceled) {
    return false;
  }
  const speed = end.speed ?? 0;
  if (Math.abs(speed) >= FLING_SPEED) {
    return Math.sign(speed) === Math.sign(offset);
  }
  return Math.abs(offset) > width * SLIDE_CLEAR;
};

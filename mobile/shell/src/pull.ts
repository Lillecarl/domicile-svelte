// A finger pulling a sheet: up on home and the notification center, down on
// the app drawer. Pure steps; swipe.ts feeds them pointer events.

/** Which way a pull goes, as the finger moves. */
export type Toward = "up" | "down";

/**
 * A finger on a sheet: where it went down and last was, when it last moved,
 * how fast it moved then (CSS pixels a millisecond, down-positive), and
 * whether it pulls yet.
 */
export type PullDrag = {
  readonly startY: number;
  readonly lastY: number;
  readonly lastT: number;
  readonly speed: number;
  readonly pulling: boolean;
};

/** How far, in CSS pixels, a finger moves before it pulls rather than taps. */
export const PULL_SLOP = 12;

/**
 * A step of a pull, as an edge gesture sends: `dy` is down-positive. An end
 * from a finger says how fast it left, as `speed`.
 */
export type Pull = {
  readonly phase: "begin" | "update" | "end";
  readonly dy: number;
  readonly canceled: boolean;
  readonly speed?: number;
};

/** A finger still this long before it lifts lets go without a fling. */
export const FLING_STALE_MS = 100;

export const pressedAt = (y: number, t: number): PullDrag => ({
  startY: y,
  lastY: y,
  lastT: t,
  speed: 0,
  pulling: false,
});

// Half the newest move's speed, half the speed before: one jittery event does not decide a fling.
const sped = (drag: PullDrag, y: number, t: number): number =>
  t > drag.lastT ? ((y - drag.lastY) / (t - drag.lastT) + drag.speed) / 2 : drag.speed;

/**
 * The finger moved to `y`. Past PULL_SLOP `toward` it begins to pull, and
 * each move after, either way, pulls by what it moved since the last.
 */
export const pullDragged = (drag: PullDrag, y: number, t: number, toward: Toward): [PullDrag, Pull[]] => {
  const speed = sped(drag, y, t);
  if (drag.pulling) {
    return [{ ...drag, lastY: y, lastT: t, speed }, [{ phase: "update", dy: y - drag.lastY, canceled: false }]];
  }
  const moved = toward === "up" ? drag.startY - y : y - drag.startY;
  if (moved < PULL_SLOP) {
    return [{ ...drag, lastY: y, lastT: t, speed }, []];
  }
  return [
    { ...drag, lastY: y, lastT: t, speed, pulling: true },
    [
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: y - drag.startY, canceled: false },
    ],
  ];
};

/** The finger lifted at `t`, or the page took it: a pull that began ends. */
export const pullLifted = (drag: PullDrag, canceled: boolean, t: number): Pull[] =>
  drag.pulling ? [{ phase: "end", dy: 0, canceled, speed: t - drag.lastT > FLING_STALE_MS ? 0 : drag.speed }] : [];

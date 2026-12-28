// A finger pulling a sheet: up on home and the notification center, down on
// the app drawer. Pure steps; swipe.ts feeds them pointer events.

/** Which way a pull goes, as the finger moves. */
export type Toward = "up" | "down";

/** A finger on a sheet: where it went down and last was, and whether it pulls yet. */
export type PullDrag = { readonly startY: number; readonly lastY: number; readonly pulling: boolean };

/** How far, in CSS pixels, a finger moves before it pulls rather than taps. */
export const PULL_SLOP = 12;

/** A step of a pull, as an edge gesture sends: `dy` is down-positive. */
export type Pull = { readonly phase: "begin" | "update" | "end"; readonly dy: number; readonly canceled: boolean };

export const pressedAt = (y: number): PullDrag => ({ startY: y, lastY: y, pulling: false });

/**
 * The finger moved to `y`. Past PULL_SLOP `toward` it begins to pull, and
 * each move after, either way, pulls by what it moved since the last.
 */
export const pullDragged = (drag: PullDrag, y: number, toward: Toward): [PullDrag, Pull[]] => {
  if (drag.pulling) {
    return [{ ...drag, lastY: y }, [{ phase: "update", dy: y - drag.lastY, canceled: false }]];
  }
  const moved = toward === "up" ? drag.startY - y : y - drag.startY;
  if (moved < PULL_SLOP) {
    return [drag, []];
  }
  return [
    { ...drag, lastY: y, pulling: true },
    [
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: y - drag.startY, canceled: false },
    ],
  ];
};

/** The finger lifted, or the page took it: a pull that began ends. */
export const pullLifted = (drag: PullDrag, canceled: boolean): Pull[] =>
  drag.pulling ? [{ phase: "end", dy: 0, canceled }] : [];

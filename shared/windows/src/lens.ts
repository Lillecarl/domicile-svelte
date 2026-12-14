/**
 * The overview's lens. Each screen shows the strip scaled by `zoom`, its
 * camera's `pan` at the middle of the room and the strip's top `top` down it.
 * This is the one map between the strip's pixels and the page's; every
 * position the overview draws or hit-tests comes from it.
 */

import type { Box } from "./columns";

type Point = { readonly x: number; readonly y: number };

/** How one screen's room looks at the strip. */
export type Look = { readonly room: Box; readonly pan: number; readonly top: number; readonly zoom: number };

/** Where strip point `at` is drawn, as an offset from the room's corner. */
export const inRoom = ({ room, pan, top, zoom }: Look, at: Point): Point => ({
  x: room.width / 2 + zoom * (at.x - pan),
  y: top + zoom * at.y,
});

/** The strip point drawn at `offset` from the room's corner. */
export const fromRoom = ({ room, pan, top, zoom }: Look, offset: Point): Point => ({
  x: (offset.x - room.width / 2) / zoom + pan,
  y: (offset.y - top) / zoom,
});

/** Where strip box `box` is drawn on the page. */
export const toPage = (look: Look, box: Box): Box => {
  const at = inRoom(look, box);
  return { x: look.room.x + at.x, y: look.room.y + at.y, width: look.zoom * box.width, height: look.zoom * box.height };
};

/** The strip box drawn as page box `box`. */
export const fromPage = (look: Look, box: Box): Box => {
  const at = fromRoom(look, { x: box.x - look.room.x, y: box.y - look.room.y });
  return { x: at.x, y: at.y, width: box.width / look.zoom, height: box.height / look.zoom };
};

/**
 * How far a tile moves in the strip drawn through `through`, so that it shows
 * as `look` draws it. Both share one zoom.
 */
export const lift = (look: Look, through: Look): Point => {
  const want = toPage(look, { x: 0, y: 0, width: 0, height: 0 });
  const got = toPage(through, { x: 0, y: 0, width: 0, height: 0 });
  return { x: (want.x - got.x) / through.zoom, y: (want.y - got.y) / through.zoom };
};

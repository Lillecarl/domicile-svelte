/**
 * Where a window's tile goes on the strip. Every tile, and every question
 * about where a window is drawn, reads its box here, so a parked or floating
 * window is placed the same way everywhere.
 */
import type { Box } from "./columns";

/** What a key's place is decided from. */
export type Places = {
  readonly parked: readonly string[];
  /** Tiled windows' boxes, in the strip's pixels before its scroll. */
  readonly boxes: ReadonlyMap<string, Box>;
  /** The parked row's boxes: only while the overview is open. */
  readonly parkedBoxes: ReadonlyMap<string, Box>;
  readonly isFloat: (key: string) => boolean;
  /** A float's box, fixed on its screen. */
  readonly floatBox: (key: string) => Box | undefined;
};

/** A key's box, and whether it stays put while the strip scrolls. */
export type Placed = { readonly box: Box | undefined; readonly fixed: boolean };

/** A parked window is in the parked row, floating or not; a float is fixed on its screen. */
export const placementOf = (key: string, places: Places): Placed => {
  if (places.parked.includes(key)) {
    return { box: places.parkedBoxes.get(key), fixed: false };
  }
  if (places.isFloat(key)) {
    return { box: places.floatBox(key), fixed: true };
  }
  return { box: places.boxes.get(key), fixed: false };
};

/** How a drawn tile is moved off its box. */
export type Offsets = {
  /** The shown strip's scroll, which a fixed tile ignores. */
  readonly scroll: number;
  /** A drag's move. */
  readonly by: { readonly x: number; readonly y: number };
  /** A workspace swipe's pull, down; a fixed tile ignores it. */
  readonly pull: number;
};

/** `box` as the strip draws it, before any lens. */
export const drawnBox = (box: Box, fixed: boolean, { scroll, by, pull }: Offsets): Box => ({
  x: box.x - (fixed ? 0 : scroll) + by.x,
  y: box.y + (fixed ? 0 : pull) + by.y,
  width: box.width,
  height: box.height,
});

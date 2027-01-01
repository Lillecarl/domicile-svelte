import type { Snippet } from "svelte";

import { moveTo } from "@domicile-svelte/svelte";

/** One of the shade's quick settings, kept in the user's order by `key`. */
export type QuickTile = {
  key: string;
  /** Named under each, as a phone's are: a bare icon does not say it opens a panel. */
  caption: string;
  /** Two columns, for a tile that shows a level in its pill. */
  wide?: boolean;
  body: Snippet;
};

/**
 * How many columns the tiles have for text `scale` times its size: the longest
 * one-word caption, "Bluetooth", fills one of five at 1.25 on the Fairphone 4.
 */
export const tileColumns = (scale: number): number => (scale > 1.2 ? 4 : 5);

/** Where the quick settings' order is kept, as a list of keys. */
export const QUICK_ORDER = "phone.quickOrder";
/** Where the tiles the user parked out of the shade are kept, in their order. */
export const QUICK_HIDDEN = "phone.quickHidden";

/** The empty part of the tiles' grid, and of the parking lot, as drop targets. */
export const GRID = ":grid";
export const LOT = ":lot";

export type QuickLayout = { readonly order: readonly string[]; readonly hidden: readonly string[] };

/**
 * `layout` with `dragged` moved onto `target`: a tile, or the empty part of
 * the grid or the lot. `shown` and `parked` are the keys drawn in each.
 * Moved into the other place, it goes before the target tile, or last.
 */
export const relocate = (
  layout: QuickLayout,
  shown: readonly string[],
  parked: readonly string[],
  dragged: string,
  target: string,
): QuickLayout => {
  const fromLot = parked.includes(dragged);
  const toLot = target === LOT || parked.includes(target);
  // The gaps of its own place: passed over on the way to a tile.
  if (target === (fromLot ? LOT : GRID)) {
    return layout;
  }
  if (fromLot && toLot) {
    return { ...layout, hidden: moveTo(layout.hidden, parked, dragged, target) };
  }
  if (!fromLot && !toLot) {
    return { ...layout, order: moveTo(layout.order, shown, dragged, target) };
  }
  const insert = (keys: readonly string[]) => {
    const rest = keys.filter((key) => key !== dragged);
    const at = rest.indexOf(target);
    return at < 0 ? [...rest, dragged] : [...rest.slice(0, at), dragged, ...rest.slice(at)];
  };
  return toLot
    ? { ...layout, hidden: insert(layout.hidden) }
    : {
        order: insert([...layout.order, ...shown.filter((key) => !layout.order.includes(key))]),
        hidden: layout.hidden.filter((key) => key !== dragged),
      };
};

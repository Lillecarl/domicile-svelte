import { arrange, moveTo } from "@domicile-svelte/svelte";

/**
 * The tray's order and the icons kept out of it. Unpinned rather than pinned,
 * so a new icon arrives in the tray.
 */
export type Pins = { order: readonly string[]; unpinned: readonly string[] };

export const pinned = (pins: Pins, key: string): boolean => !pins.unpinned.includes(key);

/** The pinned `items`, in the user's order. */
export const shownOf = <T>(pins: Pins, items: readonly T[], keyOf: (item: T) => string): T[] =>
  arrange(
    items.filter((item) => pinned(pins, keyOf(item))),
    keyOf,
    pins.order,
  );

/** `dragged` put where `target` is, among the shown ones of `keys`. */
export const moved = (pins: Pins, keys: readonly string[], dragged: string, target: string): Pins => ({
  ...pins,
  order: moveTo(
    pins.order,
    shownOf(pins, keys, (key) => key),
    dragged,
    target,
  ),
});

export const pinnedAs = (pins: Pins, key: string, on: boolean): Pins => {
  const others = pins.unpinned.filter((each) => each !== key);
  return { ...pins, unpinned: on ? others : [...others, key] };
};

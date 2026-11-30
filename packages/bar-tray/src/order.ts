/**
 * The tray icons' order and pins, as the user set them. Ported from
 * manganese's tray-order.ts and remembered-keys.ts.
 */

/** The key extension `id`'s icon is remembered by. */
export const extensionKey = (id: string): string => `extension:${id}`;

/** The key application `id`'s icon is remembered by. */
export const statusNotifierKey = (id: string): string => `status-notifier:${id}`;

/**
 * `items` in `order`: those it places first, the rest after in arrival order.
 * `order` may name absent items, which keep their place for when they return.
 */
export const arrange = <T>(items: readonly T[], keyOf: (item: T) => string, order: readonly string[]): T[] => {
  const placed = items.filter((item) => order.includes(keyOf(item)));
  const unplaced = items.filter((item) => !order.includes(keyOf(item)));
  return [...placed.toSorted((a, b) => order.indexOf(keyOf(a)) - order.indexOf(keyOf(b))), ...unplaced];
};

/**
 * `order` with `dragged` moved to `target`'s place: after it when dragged
 * right, before it when dragged left. `shown` is the keys drawn, in order:
 * unplaced ones are placed where they are drawn first.
 */
export const moveTo = (
  order: readonly string[],
  shown: readonly string[],
  dragged: string,
  target: string,
): string[] => {
  const full = [...order, ...shown.filter((key) => !order.includes(key))];
  const rightward = full.indexOf(dragged) < full.indexOf(target);
  const without = full.filter((key) => key !== dragged);
  const at = without.indexOf(target) + (rightward ? 1 : 0);
  return [...without.slice(0, at), dragged, ...without.slice(at)];
};

/** A stored list of keys, or none when it is not one. */
export const parseKeys = (stored: string | null): string[] => {
  if (stored === null) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) && parsed.every((key) => typeof key === "string") ? parsed : [];
  } catch {
    return [];
  }
};

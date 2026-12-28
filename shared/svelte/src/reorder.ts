/**
 * A row of items the user puts in their own order by dragging, kept as a list
 * of keys. Ported from manganese's tray-order.ts and remembered-keys.ts.
 */
import { between } from "./coords";
import { elementAt, pointerAt } from "./screen";
import { after } from "./timers";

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

/**
 * Start dragging item `key` from a press on it: `move` runs with the key of
 * each item the pointer passes over, read from its `attribute`. The click
 * that ends a drag does not reach the item.
 */
export const dragToReorder = (
  event: PointerEvent,
  key: string,
  attribute: `data-${string}`,
  move: (target: string) => void,
) => {
  const on = event.currentTarget;
  if (event.button !== 0 || !(on instanceof HTMLElement)) {
    return;
  }
  const from = pointerAt(event);
  let dragging = false;
  // Followed on the window, not by capturing the pointer: a captured pointer's
  // click lands on `on`, and the button inside it never sees one.
  const over = (moved: PointerEvent) => {
    const at = pointerAt(moved);
    const { x, y } = between(from, at);
    if (!dragging && Math.hypot(x, y) < 6) {
      return;
    }
    dragging = true;
    const target = elementAt(at)?.closest(`[${attribute}]`)?.getAttribute(attribute) ?? undefined;
    if (target !== undefined && target !== key) {
      move(target);
    }
  };
  const swallow = (click: MouseEvent) => {
    click.stopPropagation();
    click.preventDefault();
  };
  const up = () => {
    window.removeEventListener("pointermove", over);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    if (dragging) {
      window.addEventListener("click", swallow, { capture: true, once: true });
      after(0, () => window.removeEventListener("click", swallow, { capture: true }));
    }
  };
  window.addEventListener("pointermove", over);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
};

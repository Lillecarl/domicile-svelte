/**
 * The tray's order and the icons kept out of it, stored on this machine. One
 * for the page: the app icons and the extension actions both read it.
 */
import { after, between, elementAt, pointerAt } from "@domicile-svelte/svelte";
import { parseKeys } from "./order";
import { moved, pinned, pinnedAs, type Pins, shownOf } from "./pinning";

const ORDER = "tray-order:v1";
const UNPINNED = "tray-unpinned:v1";

const read = (key: string): string[] => {
  try {
    return parseKeys(localStorage.getItem(key));
  } catch (error) {
    console.error("[bar-tray] reading", key, error);
    return [];
  }
};

const write = (key: string, keys: readonly string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(keys));
  } catch (error) {
    console.error("[bar-tray] storing", key, error);
  }
};

class TrayPins {
  #pins = $state.raw<Pins>({ order: read(ORDER), unpinned: read(UNPINNED) });

  /** The pinned `items`, in the user's order. */
  shown = <T>(items: readonly T[], keyOf: (item: T) => string): T[] => shownOf(this.#pins, items, keyOf);

  /** Put `dragged` where `target` is, among the shown ones of `keys`. */
  move = (keys: readonly string[], dragged: string, target: string) => {
    this.#pins = moved(this.#pins, keys, dragged, target);
    write(ORDER, this.#pins.order);
  };

  pinned = (key: string): boolean => pinned(this.#pins, key);

  setPinned = (key: string, on: boolean) => {
    this.#pins = pinnedAs(this.#pins, key, on);
    write(UNPINNED, this.#pins.unpinned);
  };
}

export const trayPins = new TrayPins();

/**
 * Start dragging tray icon `key` from a press on it: `move` runs with each
 * icon (`data-tray-key`) the pointer passes over. The click that ends a drag
 * does not reach the icon.
 */
export const dragToReorder = (event: PointerEvent, key: string, move: (target: string) => void) => {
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
    const target = elementAt(at)?.closest<HTMLElement>("[data-tray-key]")?.dataset.trayKey;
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

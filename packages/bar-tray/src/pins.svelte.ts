/**
 * The tray's order and the icons kept out of it, stored on this machine. One
 * for the page: the app icons and the extension actions both read it.
 */
import { moveTo, parseKeys } from "./order";

const ORDER = "tray-order:v1";
const UNPINNED = "tray-unpinned:v1";

const read = (key: string): string[] => {
  try {
    return parseKeys(localStorage.getItem(key));
  } catch {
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
  order = $state(read(ORDER));
  // Unpinned rather than pinned, so a new icon arrives in the tray.
  unpinned = $state(read(UNPINNED));

  /** Put `dragged` where `target` is, among the `shown` keys. */
  move = (shown: readonly string[], dragged: string, target: string) => {
    this.order = moveTo(this.order, shown, dragged, target);
    write(ORDER, this.order);
  };

  pinned = (key: string): boolean => !this.unpinned.includes(key);

  setPinned = (key: string, pinned: boolean) => {
    this.unpinned = pinned
      ? this.unpinned.filter((each) => each !== key)
      : [...this.unpinned.filter((each) => each !== key), key];
    write(UNPINNED, this.unpinned);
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
  const from = { x: event.clientX, y: event.clientY };
  let dragging = false;
  // Followed on the window, not by capturing the pointer: a captured pointer's
  // click lands on `on`, and the button inside it never sees one.
  const over = (moved: PointerEvent) => {
    if (!dragging && Math.hypot(moved.clientX - from.x, moved.clientY - from.y) < 6) {
      return;
    }
    dragging = true;
    const target = document.elementFromPoint(moved.clientX, moved.clientY)?.closest<HTMLElement>("[data-tray-key]")
      ?.dataset.trayKey;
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
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }));
    }
  };
  window.addEventListener("pointermove", over);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
};

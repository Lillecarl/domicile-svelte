/**
 * The tray's order and the icons kept out of it, stored on this machine. One
 * for the page: the app icons and the extension actions both read it.
 */
import { parseKeys } from "@domicile-svelte/svelte";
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

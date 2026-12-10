/**
 * Pages out of view, let go. The engine unloads a page only while no view
 * shows it. One out of view for a while is let go: it runs on, and is drawn
 * again when it is in view.
 */

import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { tick } from "svelte";
import { SvelteSet } from "svelte/reactivity";

export type LetGoHost = {
  pages: () => readonly Page[] | undefined;
  keyOf: (page: Page) => string;
  /** Whether a tiled window shows on its screen. */
  inView: (key: string) => boolean;
  /** Whether a floating window's workspace shows. */
  floatInView: (key: string) => boolean;
  isFloating: (key: string) => boolean;
  overview: () => boolean;
  /** How long a page is out of view before it is let go, in milliseconds. */
  after: () => number;
};

export class LettingGo {
  /** Whether the engine can unload a page. The desktop an older engine hands a shell has no such call. */
  readonly unloads: boolean;
  readonly #host: LetGoHost;
  readonly #letGo = new SvelteSet<string>();
  readonly #leaving = new Map<string, ReturnType<typeof setTimeout>>();

  /** Call while a component starts: it follows the pages with an effect. */
  constructor(host: LetGoHost, { browser }: Domicile) {
    this.#host = host;
    this.unloads = "discard" in browser;
    $effect(() => {
      if (!this.unloads) {
        return;
      }
      const open = new Set<string>();
      for (const page of host.pages() ?? []) {
        const key = host.keyOf(page);
        open.add(key);
        if (host.inView(key) || (host.isFloating(key) && host.floatInView(key))) {
          clearTimeout(this.#leaving.get(key));
          this.#leaving.delete(key);
          // After the focus that brought it into view, which looks here.
          void tick().then(() => this.#letGo.delete(key));
        } else if (!this.#leaving.has(key)) {
          this.#leaving.set(
            key,
            setTimeout(() => this.#letGo.add(key), host.after()),
          );
        }
      }
      for (const [key, timer] of this.#leaving) {
        if (!open.has(key)) {
          clearTimeout(timer);
          this.#leaving.delete(key);
          this.#letGo.delete(key);
        }
      }
    });
    // The timers outlive each run of the effect above, so they go once, with the component.
    $effect(() => () => {
      for (const timer of this.#leaving.values()) {
        clearTimeout(timer);
      }
      this.#leaving.clear();
    });
  }

  /** Lets go of `key` now. */
  letGo(key: string) {
    this.#letGo.add(key);
  }

  /** Whether a view draws `page`. */
  isDrawn(page: Page, floating: boolean): boolean {
    const host = this.#host;
    const key = host.keyOf(page);
    const overview = host.overview();
    if (page.isCaptured || (!overview && (host.inView(key) || (floating && host.floatInView(key))))) {
      return true;
    }
    // The overview shows every page that runs, and wakes none that does not.
    return page.isDiscarded !== true && (overview || !this.#letGo.has(key));
  }
}

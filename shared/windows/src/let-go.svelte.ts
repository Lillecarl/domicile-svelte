/**
 * Pages out of view, let go. The engine unloads a page only while no view
 * shows it. One out of view for a while is let go: it runs on, and is drawn
 * again when it is in view.
 */

import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { Cancel, Timers } from "@domicile-svelte/svelte";
import { tick, untrack } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";

export type LetGoHost = {
  pages: () => readonly Page[] | undefined;
  keyOf: (page: Page) => string;
  /** Whether a tiled window shows on its screen. */
  inView: (key: string) => boolean;
  /** Whether a floating window's workspace shows. */
  floatInView: (key: string) => boolean;
  isFloating: (key: string) => boolean;
  overview: () => boolean;
  /**
   * Whether the shell draws over every window, as a phone's home screen does.
   * A page under it would still count as shown: it would keep its camera and
   * run unthrottled.
   */
  covered: () => boolean;
  /** How long a page is out of view before it is let go, in milliseconds. */
  after: () => number;
  /** A still of `key` as it draws now, if one can be taken. */
  preview: (key: string) => Promise<string | undefined> | undefined;
};

export class LettingGo {
  /** Whether the engine can unload a page. The desktop an older engine hands a shell has no such call. */
  readonly unloads: boolean;
  readonly #host: LetGoHost;
  readonly #letGo = new SvelteSet<string>();
  // Each page out of view, with its timer. An entry stays after its timer
  // fires: no new timer starts until the page is in view again or closes.
  readonly #leaving = new Map<string, Cancel>();
  // Pages in view at the last run, and a still of each page as it left view.
  readonly #shown = new Set<string>();
  readonly #stills = new SvelteMap<string, string>();
  // Pages out of view as the overview opened: they sleep under their stills.
  readonly #asleep = new SvelteSet<string>();

  /** Call while a component starts: it follows the pages with an effect. */
  constructor(host: LetGoHost, { browser }: Domicile, timers: Timers) {
    this.#host = host;
    this.unloads = "discard" in browser;
    // Each page out of view as the overview opens sleeps until it is in view
    // with the overview closed: in view, it would wake, and six waking at
    // once held the shell's frames 40 to 90 ms, as it opened or as it closed.
    // Only one with a still, so no tile shows empty.
    $effect(() => {
      if (!host.overview()) {
        return;
      }
      untrack(() => {
        for (const page of host.pages() ?? []) {
          const key = host.keyOf(page);
          if (this.#shown.has(key)) {
            continue;
          }
          if (this.#stills.has(key)) {
            this.#asleep.add(key);
          } else {
            // Awake in the overview, so a still as it closes costs little.
            this.#shown.add(key);
          }
        }
      });
    });
    $effect(() => {
      if (!this.unloads) {
        return;
      }
      const open = new Set<string>();
      for (const page of host.pages() ?? []) {
        const key = host.keyOf(page);
        open.add(key);
        const shown = !host.covered() && (host.inView(key) || (host.isFloating(key) && host.floatInView(key)));
        if (!host.overview()) {
          untrack(() => this.#follow(key, shown));
          if (shown) {
            this.#asleep.delete(key);
          }
        }
        if (shown) {
          this.#leaving.get(key)?.();
          this.#leaving.delete(key);
          // After the focus that brought it into view, which looks here.
          void tick().then(() => this.#letGo.delete(key));
        } else if (!this.#leaving.has(key)) {
          this.#leaving.set(
            key,
            timers.after(host.after(), () => this.#letGo.add(key)),
          );
        }
      }
      for (const [key, cancel] of this.#leaving) {
        if (!open.has(key)) {
          cancel();
          this.#leaving.delete(key);
          this.#letGo.delete(key);
          this.#shown.delete(key);
          this.#stills.delete(key);
          this.#asleep.delete(key);
        }
      }
    });
  }

  // A page leaving view is still awake: its still costs little now, and
  // would wake it later.
  #follow(key: string, shown: boolean) {
    if (shown) {
      this.#shown.add(key);
      return;
    }
    if (!this.#shown.delete(key)) {
      return;
    }
    void this.#host.preview(key)?.then((still) => {
      if (still !== undefined && !this.#shown.has(key)) {
        this.#stills.set(key, still);
      }
    });
  }

  /** Whether `key` sleeps under its still: out of view as the overview opened, and not in view since. */
  isAsleep(key: string): boolean {
    return this.#asleep.has(key);
  }

  /** The still `key` sleeps under, while it does. */
  stillOf(key: string): string | undefined {
    return this.#asleep.has(key) ? this.#stills.get(key) : undefined;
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
    if (host.covered()) {
      return page.isCaptured;
    }
    if (page.isCaptured || (!overview && (host.inView(key) || (floating && host.floatInView(key))))) {
      return true;
    }
    // The overview shows every page that runs, and wakes none that does not
    // or that sleeps under its still.
    if (this.#asleep.has(key)) {
      return !this.#letGo.has(key);
    }
    return page.isDiscarded !== true && (overview || !this.#letGo.has(key));
  }
}

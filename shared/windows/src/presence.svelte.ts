/**
 * Each page's presence, kept: what `presence.ts` decides from, and the one
 * place that changes it. A page out of view for a while is let go: it runs
 * on, and is drawn again when it is in view. A page leaving view leaves a
 * still of itself; one that comes into view, or that the overview shows,
 * sleeps under it until its tile settles.
 */

import type { BrowserWindow as Page } from "@domicile-desktop/sdk/desktop/browser";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { Cancel, Motion, Timers } from "@domicile-svelte/svelte";
import { tick, untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";

import { isDrawnIn, motionIn, nextToWake, type PresenceState, presenceOf } from "./presence";
import type { Stills } from "./stills.svelte";

export type PresenceHost = {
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
  /** Every window's stills. */
  stills: Stills;
  /** Whether `key`'s tile moves. */
  moving: (key: string) => boolean;
  /** The window with the keyboard. */
  active: () => string | undefined;
};

// The first wake waits for an ease that starts in the same flush as the
// change to show as moving; then one page wakes at a time.
const FIRST_WAKE_MS = 34;
const WAKE_GAP_MS = 100;
const STILL_LIMIT_MS = 2000;

export class Presence {
  /** Whether the engine can unload a page. The desktop an older engine hands a shell has no such call. */
  readonly unloads: boolean;
  readonly #host: PresenceHost;
  readonly #timers: Timers;
  readonly #letGo = new SvelteSet<string>();
  // Each page out of view, with its timer. An entry stays after its timer
  // fires: no new timer starts until the page is in view again or closes.
  readonly #leaving = new Map<string, Cancel>();
  // Pages in view at the last run outside the overview. Each leaves a still
  // as it leaves view: it is awake then, and a still taken later wakes it.
  // Reactive: a cover comes in the same flush as the page's view goes, and
  // the page must still be drawn when its still is asked for.
  readonly #shown = new SvelteSet<string>();
  // Pages out of view whose still is being taken, each until it comes.
  readonly #stilling = new SvelteSet<string>();
  readonly #asleep = new SvelteSet<string>();
  #waking: Cancel | undefined;

  /** Call while a component starts: it follows the pages with effects. */
  constructor(host: PresenceHost, { browser }: Domicile, timers: Timers) {
    this.#host = host;
    this.#timers = timers;
    this.unloads = "discard" in browser;
    // Only a page with a still sleeps, so no tile shows empty. One with none
    // is awake in the overview, and gets one as it leaves view after.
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
          if (host.stills.latest(key) !== undefined) {
            this.#asleep.add(key);
          } else {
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
        const shown = this.#inView(key);
        if (!host.overview()) {
          untrack(() => this.#follow(key, shown));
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
          this.#asleep.delete(key);
        }
      }
    });
    $effect(() => {
      if (this.#waiting().length > 0 && this.#waking === undefined) {
        untrack(() => {
          this.#waking = timers.after(FIRST_WAKE_MS, () => this.#wakeNext());
        });
      }
    });
  }

  #inView(key: string): boolean {
    const host = this.#host;
    return !host.covered() && (host.inView(key) || (host.isFloating(key) && host.floatInView(key)));
  }

  #follow(key: string, shown: boolean) {
    if (shown) {
      if (!this.#shown.has(key) && this.#host.stills.latest(key) !== undefined && key !== this.#host.active()) {
        this.#asleep.add(key);
      }
      this.#shown.add(key);
      return;
    }
    if (!this.#shown.delete(key)) {
      return;
    }
    const taking = this.#host.stills.take(key);
    if (taking === undefined) {
      return;
    }
    this.#stilling.add(key);
    // A capture that never answers would keep a covered page running, its camera too.
    const limit = this.#timers.after(STILL_LIMIT_MS, () => this.#stilling.delete(key));
    void taking.finally(() => {
      limit();
      this.#stilling.delete(key);
    });
  }

  /**
   * A still of `key` for whoever asks, as a phone's Recents card: a new one
   * of a window that draws anyway or has just left view, and of a page out
   * of view the one it left, unless it has none. With no new one, the
   * latest, kept from the last session too.
   */
  stillFor(key: string): Promise<string | undefined> | undefined {
    const stills = this.#host.stills;
    const page = this.#host.pages()?.find((each) => this.#host.keyOf(each) === key);
    if (page === undefined || this.#shown.has(key) || this.stateOf(page) === "shown") {
      return stills.picture(key);
    }
    return stills.newest(key) ?? stills.picture(key);
  }

  // Sleeping pages in view whose tiles have settled, outside the overview.
  #waiting(): string[] {
    const host = this.#host;
    if (host.overview()) {
      return [];
    }
    return [...this.#asleep].filter((key) => this.#inView(key) && !host.moving(key));
  }

  #wakeNext() {
    this.#waking = undefined;
    const key = nextToWake(this.#waiting(), this.#host.active());
    if (key === undefined) {
      return;
    }
    this.#asleep.delete(key);
    if (this.#waiting().length > 0) {
      this.#waking = this.#timers.after(WAKE_GAP_MS, () => this.#wakeNext());
    }
  }

  /** Lets go of `key` now. */
  letGo(key: string) {
    this.#letGo.add(key);
  }

  /**
   * Whether `key`'s page is in view, or left it and its still is being taken:
   * a layout that hides what is not in view draws it until this ends.
   */
  isStilling(key: string): boolean {
    return this.#shown.has(key) || this.#stilling.has(key);
  }

  /** What becomes of `page`. */
  stateOf(page: Page): PresenceState {
    const host = this.#host;
    const key = host.keyOf(page);
    return presenceOf({
      captured: page.isCaptured,
      stilling: this.isStilling(key),
      covered: host.covered(),
      inView: this.#inView(key),
      overview: host.overview(),
      active: key === host.active(),
      asleep: this.#asleep.has(key),
      letGo: this.#letGo.has(key),
      discarded: page.isDiscarded === true,
    });
  }

  /** Whether a view draws `page`. */
  isDrawn(page: Page): boolean {
    return isDrawnIn(this.stateOf(page));
  }

  /** The motion of `key`'s view: `page` for a browser window, none for a native one. */
  motionOf(key: string, page: Page | undefined): Motion {
    const moving = this.#host.moving(key);
    return page === undefined ? motionIn("shown", moving) : motionIn(this.stateOf(page), moving);
  }

  /** The still `page`'s tile draws while it sleeps. */
  stillOf(page: Page): string | undefined {
    const state = this.stateOf(page);
    const key = this.#host.keyOf(page);
    return state === "asleep" || (state === "released" && this.#asleep.has(key))
      ? this.#host.stills.latest(key)
      : undefined;
  }
}

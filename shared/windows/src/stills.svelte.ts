/**
 * Stills of windows, one store for every use: the overview's sleeping
 * pages, a resize's crossfade, a phone's Recents cards. A capture makes the
 * window draw, so it wakes a sleeping page; the latest still of each window
 * is kept for whoever needs one later.
 */

import { SvelteMap } from "svelte/reactivity";

export class Stills {
  readonly #capture: (key: string) => Promise<string | undefined> | undefined;
  readonly #latest = new SvelteMap<string, string>();
  readonly #taking = new Map<string, Promise<string | undefined>>();

  /** `capture` takes a still of a window as it draws now, if one can be taken. */
  constructor(capture: (key: string) => Promise<string | undefined> | undefined) {
    this.#capture = capture;
  }

  /** A still of `key` as it draws now. Asked again before it comes, the same one. */
  take(key: string): Promise<string | undefined> | undefined {
    const running = this.#taking.get(key);
    if (running !== undefined) {
      return running;
    }
    const capturing = this.#capture(key);
    if (capturing === undefined) {
      return undefined;
    }
    const taking = capturing.then((still) => {
      if (this.#taking.get(key) === taking) {
        this.#taking.delete(key);
      }
      if (still !== undefined) {
        this.#latest.set(key, still);
      }
      return still;
    });
    this.#taking.set(key, taking);
    return taking;
  }

  /** The still being taken of `key`, or else the latest. */
  newest(key: string): Promise<string | undefined> | undefined {
    const latest = this.#latest.get(key);
    return this.#taking.get(key) ?? (latest === undefined ? undefined : Promise.resolve(latest));
  }

  /** The latest still taken of `key`. */
  latest(key: string): string | undefined {
    return this.#latest.get(key);
  }

  /** Forgets the stills of every window but `open`'s. */
  keepOnly(open: ReadonlySet<string>) {
    for (const key of [...this.#latest.keys(), ...this.#taking.keys()]) {
      if (!open.has(key)) {
        this.#latest.delete(key);
        this.#taking.delete(key);
      }
    }
  }
}

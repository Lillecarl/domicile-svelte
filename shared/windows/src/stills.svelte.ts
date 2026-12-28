/**
 * Stills of windows, one store for every use: the overview's sleeping
 * pages, a resize's crossfade, a phone's Recents cards. A capture makes the
 * window draw, so it wakes a sleeping page; the latest still of each window
 * is kept for whoever needs one later.
 */

import { SvelteMap } from "svelte/reactivity";

/** Where stills outlive the shell page, so a restored window has a picture before it draws. */
export type KeptStills = {
  get: (key: string) => Promise<string | undefined>;
  put: (key: string, still: string) => void;
  delete: (key: string) => void;
  keys: () => Promise<readonly string[]>;
};

export class Stills {
  readonly #capture: (key: string) => Promise<string | undefined> | undefined;
  readonly #kept: KeptStills | undefined;
  readonly #latest = new SvelteMap<string, string>();
  readonly #taking = new Map<string, Promise<string | undefined>>();

  /** `capture` takes a still of a window as it draws now, if one can be taken; `kept` keeps each window's latest. */
  constructor(capture: (key: string) => Promise<string | undefined> | undefined, kept?: KeptStills) {
    this.#capture = capture;
    this.#kept = kept;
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
        this.#kept?.put(key, still);
      }
      return still;
    });
    this.#taking.set(key, taking);
    return taking;
  }

  /**
   * A still of `key` as it draws now, or else the latest, kept ones too: a
   * Recents card wants any picture. Not for a crossfade, where an old one
   * shows the wrong frame.
   */
  async picture(key: string): Promise<string | undefined> {
    return (await this.take(key)) ?? this.#recall(key);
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

  /** Forgets the stills of every window but `open`'s, here only: a window may still come back from the last session. */
  keepOnly(open: ReadonlySet<string>) {
    for (const key of [...this.#latest.keys(), ...this.#taking.keys()]) {
      if (!open.has(key)) {
        this.#latest.delete(key);
        this.#taking.delete(key);
      }
    }
  }

  /** Forgets the stills of every window but `open`'s, kept ones too. `open` must hold the last session's windows. */
  async prune(open: ReadonlySet<string>) {
    this.keepOnly(open);
    for (const key of (await this.#kept?.keys()) ?? []) {
      if (!open.has(key)) {
        this.#kept?.delete(key);
      }
    }
  }

  /** `from`'s still is `to`'s now: a window of the last session opened again under a new key. */
  async rename(from: string, to: string) {
    const still = this.#latest.get(from) ?? (await this.#kept?.get(from));
    this.#latest.delete(from);
    this.#kept?.delete(from);
    if (still !== undefined) {
      this.#latest.set(to, still);
      this.#kept?.put(to, still);
    }
  }

  async #recall(key: string): Promise<string | undefined> {
    const latest = this.#latest.get(key);
    if (latest !== undefined) {
      return latest;
    }
    const kept = await this.#kept?.get(key);
    if (kept !== undefined && !this.#latest.has(key)) {
      this.#latest.set(key, kept);
    }
    return kept;
  }
}

/**
 * Stills of windows, one store for every use: the overview's sleeping
 * pages, a resize's crossfade, a phone's Recents cards. A capture makes the
 * window draw, so it wakes a sleeping page; the latest still of each window
 * is kept for whoever needs one later.
 */

import { SvelteMap } from "svelte/reactivity";

/** Where stills outlive the shell page, by page id, so a restored page has a picture before it draws. */
export type KeptStills = {
  get: (id: string) => Promise<string | undefined>;
  put: (id: string, still: string) => void;
  delete: (id: string) => void;
  ids: () => Promise<readonly string[]>;
};

/**
 * Stills kept in `store` by the id `idOf` gives a window's page. Not by the
 * window's key: the engine counts browser windows from 1 each time it
 * starts, so a key names another page after a restart.
 */
export type Keeping = {
  readonly store: KeptStills;
  readonly idOf: (key: string) => string | undefined;
};

export class Stills {
  readonly #capture: (key: string) => Promise<string | undefined> | undefined;
  readonly #keeping: Keeping | undefined;
  readonly #latest = new SvelteMap<string, string>();
  readonly #taking = new Map<string, Promise<string | undefined>>();

  /** `capture` takes a still of a window as it draws now, if one can be taken; `keeping` keeps each page's latest. */
  constructor(capture: (key: string) => Promise<string | undefined> | undefined, keeping?: Keeping) {
    this.#capture = capture;
    this.#keeping = keeping;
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
        const id = this.#keeping?.idOf(key);
        if (id !== undefined) {
          this.#keeping?.store.put(id, still);
        }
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

  /** Forgets the stills of every window but `open`'s, here only: a page may come back from the last session. */
  keepOnly(open: ReadonlySet<string>) {
    for (const key of [...this.#latest.keys(), ...this.#taking.keys()]) {
      if (!open.has(key)) {
        this.#latest.delete(key);
        this.#taking.delete(key);
      }
    }
  }

  /** Forgets the stills of every window but `open`'s, kept ones too. `open` must hold the last session's sleeping pages. */
  async prune(open: ReadonlySet<string>) {
    this.keepOnly(open);
    const keeping = this.#keeping;
    if (keeping === undefined) {
      return;
    }
    const ids = new Set([...open].flatMap((key) => keeping.idOf(key) ?? []));
    for (const id of await keeping.store.ids()) {
      if (!ids.has(id)) {
        keeping.store.delete(id);
      }
    }
  }

  async #recall(key: string): Promise<string | undefined> {
    const latest = this.#latest.get(key);
    const id = this.#keeping?.idOf(key);
    if (latest !== undefined || id === undefined) {
      return latest;
    }
    const kept = await this.#keeping?.store.get(id);
    if (kept !== undefined && !this.#latest.has(key)) {
      this.#latest.set(key, kept);
    }
    return kept;
  }
}

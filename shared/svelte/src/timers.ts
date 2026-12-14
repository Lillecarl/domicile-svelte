import { onDestroy } from "svelte";

/** Stops what started it. Calling it again does nothing. */
export type Cancel = () => void;

/** Runs `fn` once after `ms`. The cancel works as an effect's teardown: `$effect(() => after(ms, fn))`. */
export const after = (ms: number, fn: () => void): Cancel => {
  const timer = setTimeout(fn, ms);
  return () => clearTimeout(timer);
};

/** Runs `fn` every `ms` until cancelled. */
export const every = (ms: number, fn: () => void): Cancel => {
  const timer = setInterval(fn, ms);
  return () => clearInterval(timer);
};

/** `run` once changes rest, or now: what `coalesce` returns. */
export type Coalesced = {
  /** Something changed: `run` once changes rest for `quiet`, and no later than `most` after the first. */
  poke(): void;
  /** Runs `run` now, if anything changed since it last ran. */
  flush(): void;
  /** Forgets the change. */
  cancel(): void;
};

/**
 * Runs `run` once changes rest for `quiet` milliseconds, and at least every
 * `most` while they keep coming. A wait that every change starts again never
 * ends while a window changes on every frame: the session went unsaved, and
 * a reload restored a layout minutes old.
 */
export const coalesce = (quiet: number, most: number, run: () => void): Coalesced => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let since: number | undefined;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    since = undefined;
  };
  const flush = () => {
    if (since !== undefined) {
      cancel();
      run();
    }
  };
  return {
    poke: () => {
      const now = Date.now();
      since ??= now;
      clearTimeout(timer);
      timer = setTimeout(flush, Math.max(0, Math.min(quiet, since + most - now)));
    },
    flush,
    cancel,
  };
};

/** Resolves after `ms`, or at once when `signal` aborts. */
export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });

/** One timer at a time: starting it again replaces the one that waits. */
export interface Slot {
  start(ms: number, fn: () => void): void;
  cancel(): void;
  readonly pending: boolean;
}

/**
 * The timers of one owner, a component or a store, which all stop when the
 * owner ends. A timer that outlives its owner acts on state nothing shows.
 */
export class Timers {
  readonly #live = new Set<Cancel>();
  #ended = false;

  #track(start: (done: () => void) => Cancel): Cancel {
    if (this.#ended) return () => undefined;
    const cancel = () => {
      stop();
      this.#live.delete(cancel);
    };
    this.#live.add(cancel);
    const stop = start(cancel);
    return cancel;
  }

  after(ms: number, fn: () => void): Cancel {
    return this.#track((done) =>
      after(ms, () => {
        done();
        fn();
      }),
    );
  }

  every(ms: number, fn: () => void): Cancel {
    return this.#track(() => every(ms, fn));
  }

  /** Waits `ms` unless the owner ends first, which resolves it at once. */
  sleep(ms: number): Promise<void> {
    const ended = new AbortController();
    const cancel = this.#track(() => () => ended.abort());
    return sleep(ms, ended.signal).finally(cancel);
  }

  slot(): Slot {
    let cancel: Cancel | undefined;
    return {
      start: (ms, fn) => {
        cancel?.();
        cancel = this.after(ms, () => {
          cancel = undefined;
          fn();
        });
      },
      cancel: () => {
        cancel?.();
        cancel = undefined;
      },
      get pending() {
        return cancel !== undefined;
      },
    };
  }

  /** Whether the owner has ended. */
  get ended(): boolean {
    return this.#ended;
  }

  /** Stops every timer and refuses new ones. */
  end(): void {
    this.#ended = true;
    for (const cancel of [...this.#live]) cancel();
  }
}

/** Timers that stop as the calling component unmounts. Call it while the component starts. */
export const useTimers = (): Timers => {
  const timers = new Timers();
  onDestroy(() => timers.end());
  return timers;
};

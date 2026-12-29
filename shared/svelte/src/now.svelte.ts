import { createSubscriber } from "svelte/reactivity";

import { after, type Cancel, every } from "./timers";

/** `read()`, rerunning its readers every `intervalMs` while read: no timer runs while nothing reads it. */
export const ticking = <T>(intervalMs: number, read: () => T): { readonly current: T } => {
  const subscribe = createSubscriber((update) => every(intervalMs, update));
  return {
    get current() {
      subscribe();
      return read();
    },
  };
};

/** The current time, rerunning its readers every `intervalMs` while read. */
export const now = (intervalMs = 1000): { readonly current: Date } => ticking(intervalMs, () => new Date());

const MINUTE_MS = 60_000;

/**
 * The current time, rerunning its readers as each minute starts while read:
 * for a clock that shows minutes. A fixed interval lags by up to a whole
 * interval, and a short one wakes the CPU for nothing.
 */
export const minutes = (): { readonly current: Date } => {
  const subscribe = createSubscriber((update) => {
    let cancel: Cancel = () => undefined;
    const next = () => {
      // A few ms past the boundary, so the new minute has begun when it reads.
      cancel = after(MINUTE_MS - (Date.now() % MINUTE_MS) + 20, () => {
        update();
        next();
      });
    };
    // The engine holds a hidden page's timers, as while the screens are dark:
    // without this, a phone that wakes shows the time it went dark at until
    // the held timer runs, seconds later.
    const shown = () => {
      if (document.visibilityState === "visible") {
        cancel();
        update();
        next();
      }
    };
    next();
    document.addEventListener("visibilitychange", shown);
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", shown);
    };
  });
  return {
    get current() {
      subscribe();
      return new Date();
    },
  };
};

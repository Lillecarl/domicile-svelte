import { createSubscriber } from "svelte/reactivity";

/** The current time, rerunning its readers every `intervalMs` while read. */
export const now = (intervalMs = 1000): { readonly current: Date } => {
  const subscribe = createSubscriber((update) => {
    const timer = setInterval(update, intervalMs);
    return () => clearInterval(timer);
  });
  return {
    get current() {
      subscribe();
      return new Date();
    },
  };
};

const MINUTE_MS = 60_000;

/**
 * The current time, rerunning its readers as each minute starts while read:
 * for a clock that shows minutes. A fixed interval lags by up to a whole
 * interval, and a short one wakes the CPU for nothing.
 */
export const minutes = (): { readonly current: Date } => {
  const subscribe = createSubscriber((update) => {
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      // A few ms past the boundary, so the new minute has begun when it reads.
      timer = setTimeout(
        () => {
          update();
          next();
        },
        MINUTE_MS - (Date.now() % MINUTE_MS) + 20,
      );
    };
    // The engine holds a hidden page's timers, as while the screens are dark:
    // without this, a phone that wakes shows the time it went dark at until
    // the held timer runs, seconds later.
    const shown = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        update();
        next();
      }
    };
    next();
    document.addEventListener("visibilitychange", shown);
    return () => {
      clearTimeout(timer);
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

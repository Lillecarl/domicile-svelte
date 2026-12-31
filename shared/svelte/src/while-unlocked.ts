import type { Session } from "@domicile-desktop/sdk/desktop/session";

import type { Watch } from "./listen.svelte";

/**
 * `watch` while the desk is unlocked, stopped while it is locked: for a value
 * the lock refuses. The compositor may ask polkit about each refused call, so
 * a watch that tries again costs a dark phone its sleep. The last value stays.
 */
export const whileUnlocked =
  <Value>(session: Pick<Session, "locked" | "on">, watch: Watch<Value>): Watch<Value> =>
  (onValue) => {
    let stop: (() => void) | undefined;
    const changed = () => {
      if (session.locked === true) {
        stop?.();
        stop = undefined;
      } else {
        stop ??= watch(onValue);
      }
    };
    changed();
    const stopHearing = session.on("lockchange", changed);
    return () => {
      stopHearing();
      stop?.();
    };
  };

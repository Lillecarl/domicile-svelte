import type { Session } from "@domicile-desktop/sdk/desktop/session";

import type { Watch } from "./listen.svelte";

/**
 * `watch`, started again each time the desk unlocks.
 *
 * While the desk is locked the compositor refuses every D-Bus call that is not
 * a lock-screen readout (domicile docs/LOCK.md), NetworkManager's included. A
 * watch whose read was refused reports the `Err` and reads again only on the
 * service's next signal, which can be long after the unlock: the status bar
 * then showed no Wi-Fi while joined. `@domicile-desktop/system-network` wraps
 * its own React hooks the same way but does not export the wrapper.
 */
export const acrossLocks =
  <Value>(session: Pick<Session, "locked" | "on">, watch: Watch<Value>): Watch<Value> =>
  (onValue) => {
    let locked = false;
    let stop = watch(onValue);
    const changed = () => {
      const now = session.locked;
      if (now === undefined) {
        return;
      }
      if (locked && !now) {
        stop();
        stop = watch(onValue);
      }
      locked = now;
    };
    changed();
    const stopHearing = session.on("lockchange", changed);
    return () => {
      stopHearing();
      stop();
    };
  };

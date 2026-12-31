// In a call held to the ear the screen must take no touch: a cheek would press
// Mute or Hang up. The proximity sensor says when.

import type { Domicile } from "@domicile-desktop/sdk/shell";
import { acrossLocks, type Watch } from "@domicile-svelte/svelte";
import { untrack } from "svelte";

import { type SensorBus, watchClaimed } from "./sensor-proxy";

/** Whether something is right before the screen. */
export const watchNear = (dbus: SensorBus): Watch<boolean> => {
  const watch = watchClaimed(dbus, "Proximity");
  return (onValue) => watch((properties) => onValue(properties["ProximityNear"]?.value === true));
};

/**
 * Tells `onnear` when something comes before the screen and leaves it, while
 * `calling()` and the call is not `loud()`, on the loudspeaker. When that ends
 * it tells that nothing is near. The sensor measures at no other time.
 */
export const atEar = (
  domicile: Pick<Domicile, "dbus" | "session">,
  calling: () => boolean,
  loud: () => boolean,
  onnear: (near: boolean) => void,
): void => {
  const near = acrossLocks(domicile.session, watchNear(domicile.dbus));
  let covered = $state(false);
  // One value: `loud` reads the sound, which is new at each change of a volume or a stream.
  const measuring = $derived(calling() && !loud());

  $effect(() => {
    if (!measuring) {
      return;
    }
    const stop = near((is) => (covered = is));
    return () => {
      stop();
      covered = false;
    };
  });
  // Not told from the teardown above: Svelte gives a teardown the state from before
  // the change that caused it, and `onnear` would write that back over the change.
  $effect(() => {
    const is = covered;
    untrack(() => onnear(is));
  });
};

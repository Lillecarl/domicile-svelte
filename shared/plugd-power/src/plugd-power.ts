import { acrossLocks, listen, retainable } from "@domicile-svelte/svelte";

import { type PowerDetails, watchPlugd } from "./plugd";

/**
 * plugd's power, one watch for the whole shell: `useRetained(plugdPower).current`,
 * undefined until read or where no plugd runs. The status bar, the lock screen
 * and the port's tile show it at once, and each read of its own would ask the
 * bus the same after every signal.
 */
export const plugdPower = retainable((domicile) =>
  listen(acrossLocks<PowerDetails>(domicile.session, (on) => watchPlugd(domicile, on))),
);

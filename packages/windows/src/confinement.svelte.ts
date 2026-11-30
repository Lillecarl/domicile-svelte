import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import type { ClientWindow } from "@domicile-desktop/sdk/desktop/windows";

import type { Box } from "./columns";
import { confinedTo, confineFor, followPointerLock } from "./pointer";

export type ConfinementHost = {
  list: () => readonly ClientWindow[];
  focused: () => string | undefined;
  /** Where a window is once it settles, in the page; none while it is not placed. */
  boxOf: (key: string) => Box | undefined;
  /** While the overview is open, no window holds the pointer. */
  overview: () => boolean;
};

/**
 * Locks and confines the pointer for the window with the keyboard, as its
 * client asks. A confinement is held once the engine holds it, and let go when
 * the window that asked loses the keyboard. Call while a component starts.
 */
export const followConfinement = (host: ConfinementHost, { pointer, windows }: Domicile) => {
  $effect(() => followPointerLock(windows));

  const confined = $derived(confineFor(host.list(), host.focused()));
  const confinedKey = $derived(confined?.appId);
  const confinement = $derived.by(() => {
    const box = confined === undefined || host.overview() ? undefined : host.boxOf(confined.appId);
    return confined === undefined || box === undefined ? "[]" : JSON.stringify(confinedTo(confined, box));
  });
  const isConfined = $derived(confinement !== "[]");
  $effect(() => {
    const key = confinedKey;
    if (key === undefined || !isConfined) {
      return undefined;
    }
    let held = true;
    let said = false;
    const stop = $effect.root(() => {
      $effect(() => {
        pointer
          .confine(JSON.parse(confinement) as Box[])
          .then(() => {
            if (held && !said) {
              said = true;
              windows.pointerConstrained(key, true);
            }
          })
          .catch((error: unknown) => console.error("[windows] confining the pointer", error));
      });
    });
    return () => {
      held = false;
      stop();
      pointer.confine([]).catch((error: unknown) => console.error("[windows] letting the pointer go", error));
      if (said) {
        windows.pointerConstrained(key, false);
      }
    };
  });
};

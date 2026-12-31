// The phone's idle stages: the screen dims, then turns off. Each stage is a
// watch on the compositor's idle clock, which counts from the last input and
// outlives the page, so a reloaded shell's watch hears a stage already due at
// once and the shell keeps no timer of its own.

import type { Session } from "@domicile-desktop/sdk/desktop/session";
import { after, fromListening } from "@domicile-svelte/svelte";

/** How long without input each stage waits, in seconds; dim 0 never dims. */
export type StageSeconds = {
  readonly dim: number;
  readonly off: number;
  readonly lockedOff: number;
};

export type IdleStages = {
  /** Whether the dim stage is due: no input for the dim wait, and the screen not off yet. */
  readonly dimmed: boolean;
};

/** A dim at or after screen off would never show. */
export const dims = (seconds: StageSeconds): boolean => seconds.dim >= 1 && seconds.dim < seconds.off;

/**
 * Watches the idle clock for each stage of `seconds()`, and calls `off` each
 * time the screen-off wait passes: `lockedOff` on the lock screen, `off`
 * otherwise. A changed wait, or a lock change, starts that watch again.
 *
 * No stage comes while `held()`, as while a call rings: the idle clock counts
 * on from when the call lit the screen, for nobody touches a phone that only
 * rings. A watch started as the hold ends would so be due at once. The screen
 * stays lit for the wait once more first, and shows how the call ended.
 */
export const idleStages = (
  session: Pick<Session, "idleAfter">,
  seconds: () => StageSeconds,
  locked: () => boolean,
  held: () => boolean,
  off: () => void,
): IdleStages => {
  let dimmed = $state(false);
  // Between a hold and the end of the wait after it.
  let resting = $state(false);

  $effect(() => {
    const wait = seconds();
    if (held() || resting || !dims(wait)) {
      return;
    }
    const stop = fromListening(
      () => session.idleAfter(wait.dim),
      "the dim wait",
    )((idle) => {
      dimmed = idle;
    });
    return () => {
      stop();
      dimmed = false;
    };
  });

  const offWait = () => (locked() ? seconds().lockedOff : seconds().off);
  $effect(() => {
    if (held()) {
      resting = true;
    } else if (resting) {
      return after(offWait() * 1000, () => (resting = false));
    }
  });
  $effect(() => {
    if (held() || resting) {
      return;
    }
    return fromListening(
      () => session.idleAfter(offWait()),
      "the screen-off wait",
    )((idle) => {
      if (idle) {
        off();
      }
    });
  });

  return {
    get dimmed() {
      return dimmed;
    },
  };
};

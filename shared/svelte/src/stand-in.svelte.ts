import { getContext, setContext, untrack } from "svelte";

import type { Cancel } from "./timers";

/**
 * Keys drawn in place of the on-screen keyboard, such as a lock screen's PIN
 * pad. While any field holds a stand-in, the on-screen keyboard stays hidden.
 */
export class KeyboardStandIns {
  #held = $state(0);

  /** Whether the on-screen keyboard gives way. */
  get active(): boolean {
    return this.#held > 0;
  }

  /**
   * Hide the on-screen keyboard until the answer is called; calling it twice does nothing.
   * Safe from an effect: `+=` reads the count, and a tracked read made the caller rerun on
   * its own write until Svelte stopped it (effect_update_depth_exceeded).
   */
  take(): Cancel {
    untrack(() => (this.#held += 1));
    let held = true;
    return () => {
      if (held) {
        held = false;
        untrack(() => (this.#held -= 1));
      }
    };
  }
}

const key = Symbol("keyboard stand-ins");

/** For a shell with an on-screen keyboard: fields under this component can stand in for it. */
export const provideKeyboardStandIns = (): KeyboardStandIns => setContext(key, new KeyboardStandIns());

/** The shell's stand-ins, if it draws an on-screen keyboard. */
export const useKeyboardStandIns = (): KeyboardStandIns | undefined => getContext<KeyboardStandIns | undefined>(key);

import type { Attachment } from "svelte/attachments";

import { after, type Cancel } from "./timers";

/** How long a press lasts before it is a hold, as a phone keypad's 0 for "+". */
export const HOLD_MS = 500;

/**
 * A button that does one thing on a tap and another when held, such as a
 * keypad's 0 that types "+" when held. A finger's tap counts on release; a
 * press that leaves the button or is cancelled does nothing. Enter or Space
 * on the focused button is a tap.
 */
export const tapOrHold =
  ({ tap, hold, holdMs = HOLD_MS }: { tap: () => void; hold: () => void; holdMs?: number }): Attachment<HTMLElement> =>
  (button) => {
    let waiting: Cancel | undefined;
    let down = false;
    let held = false;
    const stop = () => {
      waiting?.();
      waiting = undefined;
      down = false;
    };
    const pressed = (event: PointerEvent) => {
      if (event.button !== 0) {
        return;
      }
      down = true;
      held = false;
      waiting = after(holdMs, () => {
        waiting = undefined;
        held = true;
        hold();
      });
    };
    const released = () => {
      if (down && !held) {
        tap();
      }
      stop();
    };
    // A pointer's click comes after its release, which already counted.
    const clicked = (event: MouseEvent) => {
      if (event.detail === 0) {
        tap();
      }
    };
    button.addEventListener("pointerdown", pressed);
    button.addEventListener("pointerup", released);
    button.addEventListener("pointerleave", stop);
    button.addEventListener("pointercancel", stop);
    button.addEventListener("click", clicked);
    return () => {
      stop();
      button.removeEventListener("pointerdown", pressed);
      button.removeEventListener("pointerup", released);
      button.removeEventListener("pointerleave", stop);
      button.removeEventListener("pointercancel", stop);
      button.removeEventListener("click", clicked);
    };
  };

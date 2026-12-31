// Waiting for a change of the page to be on the screen, before the screen goes off.

import type { Timers } from "@domicile-svelte/svelte";

/** A page on a dark screen gets no frames: what waits for one goes on after this. */
export const NO_FRAME_MS = 250;

/**
 * Runs `then` once the page's present state was drawn. The first frame's
 * callback runs before that frame is drawn, so the second one is waited for.
 */
export const onceDrawn = (
  timers: Pick<Timers, "after">,
  then: () => void,
  nextFrame: (callback: () => void) => void = (callback) => void requestAnimationFrame(callback),
): void => {
  let waits = true;
  const goOn = () => {
    if (waits) {
      waits = false;
      cancel();
      then();
    }
  };
  const cancel = timers.after(NO_FRAME_MS, goOn);
  nextFrame(() => nextFrame(goOn));
};

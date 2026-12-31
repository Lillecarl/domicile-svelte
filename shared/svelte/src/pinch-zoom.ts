/**
 * Whether two fingers magnify a page. Off, a tap or a scroll with a second
 * finger resting on the glass leaves the page as it is.
 */

/** Scrolls and taps, but no pinch and no double tap that magnifies. */
const UNZOOMED = "pan-x pan-y";

/** A pinch back to the smallest size may end this far above 1. */
const NEARLY = 1.01;

type Viewport = Pick<VisualViewport, "scale" | "onresize">;

/**
 * Lets a pinch magnify the page of `root`, or not. A page that is magnified
 * when it is refused keeps the pinch until the person brings it back to its
 * own size: a page cannot set its scale, so it would stay magnified.
 */
export const allowPinchZoom = (
  root: Pick<HTMLElement, "style">,
  allowed: boolean,
  viewport: Viewport | null = window.visualViewport,
): void => {
  const settle = () => {
    const free = allowed || (viewport !== null && viewport.scale > NEARLY);
    root.style.touchAction = free ? "" : UNZOOMED;
  };
  settle();
  // The one handler, not a listener for each call: the last answer counts.
  if (viewport !== null) viewport.onresize = allowed ? null : settle;
};

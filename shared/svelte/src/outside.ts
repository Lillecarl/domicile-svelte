import type { Cancel } from "./timers";

/**
 * Marks a surface that acts for whatever is open, such as the on-screen
 * keyboard: a press on it is inside every panel, menu and popup.
 */
export const PART_OF_EVERY_SURFACE = "data-keeps-popups";

/** Whether a press on `target` falls outside every one of `inside`. */
export const outsideOf = (target: EventTarget | null, inside: readonly (Node | undefined)[]): boolean => {
  if (!(target instanceof Node)) {
    return false;
  }
  const element = target instanceof Element ? target : target.parentElement;
  if (element?.closest(`[${PART_OF_EVERY_SURFACE}]`) != null) {
    return false;
  }
  return !inside.some((node) => node?.contains(target) === true);
};

/**
 * Call `pressed` on each press outside every one of `inside()`. The only way a
 * surface closes on an outside press (outside-owners.test.ts): a handler of
 * its own would close it under the on-screen keyboard's keys.
 */
export const onPressOutside = (
  inside: () => readonly (Node | undefined)[],
  pressed: (target: Node) => void,
): Cancel => {
  const listener = (event: Event) => {
    const target = event.target;
    if (target instanceof Node && outsideOf(target, inside())) {
      pressed(target);
    }
  };
  document.addEventListener("pointerdown", listener, true);
  return () => document.removeEventListener("pointerdown", listener, true);
};

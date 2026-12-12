import type { Attachment } from "svelte/attachments";

import { type UpDrag, upDragged, upLifted, type UpSwipe } from "./home";

/**
 * Hand `onswipe` each step of a finger moving up on the element. Once it
 * pulls, the element holds the pointer, so the press under the finger is no
 * tap. A press on a slider is its own: a drag along it that rises is no swipe.
 */
export const swipeUp =
  (onswipe: (swipe: UpSwipe) => void): Attachment<HTMLElement> =>
  (element) => {
    let drag: { id: number; at: UpDrag } | undefined;
    const pressed = (event: PointerEvent) => {
      const onSlider = event.target instanceof Element && event.target.closest('input, [role="slider"]') !== null;
      if (event.isPrimary && !onSlider) {
        drag = { id: event.pointerId, at: { startY: event.clientY, lastY: event.clientY, pulling: false } };
      }
    };
    const moved = (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) {
        return;
      }
      const was = drag.at.pulling;
      const [at, swipes] = upDragged(drag.at, event.clientY);
      drag = { ...drag, at };
      if (!was && at.pulling) {
        element.setPointerCapture(event.pointerId);
      }
      swipes.forEach(onswipe);
    };
    const lifted = (event: PointerEvent) => {
      if (drag?.id === event.pointerId) {
        upLifted(drag.at, event.type === "pointercancel").forEach(onswipe);
        drag = undefined;
      }
    };
    element.addEventListener("pointerdown", pressed);
    element.addEventListener("pointermove", moved);
    element.addEventListener("pointerup", lifted);
    element.addEventListener("pointercancel", lifted);
    return () => {
      element.removeEventListener("pointerdown", pressed);
      element.removeEventListener("pointermove", moved);
      element.removeEventListener("pointerup", lifted);
      element.removeEventListener("pointercancel", lifted);
    };
  };

import { pointerAt } from "@domicile-svelte/svelte";
import type { Attachment } from "svelte/attachments";

import { alongOf, pressedAt, type Pull, type PullDrag, pullDragged, pullLifted, type Toward } from "./pull";

/**
 * Hand `onpull` each step of a finger pulling the element `toward` a side.
 * Once it pulls, the element holds the pointer, so the press under the finger
 * is no tap. A finger that goes across the pull's axis first is another
 * gesture's, such as a scroll or a swipe on a card, and never pulls. A press
 * on a slider is its own: a drag along it is no pull. A press `mayPull` turns
 * down, such as one in a list scrolled away from its top, never pulls.
 */
export const swipe =
  (toward: Toward, onpull: (pull: Pull) => void, mayPull?: (event: PointerEvent) => boolean): Attachment<HTMLElement> =>
  (element) => {
    let drag: { id: number; at: PullDrag } | undefined;
    const pressed = (event: PointerEvent) => {
      const onSlider =
        event.target instanceof Element && event.target.closest('input[type="range"], [role="slider"]') !== null;
      if (event.isPrimary && !onSlider && (mayPull?.(event) ?? true)) {
        drag = { id: event.pointerId, at: pressedAt(...alongOf(pointerAt(event), toward), event.timeStamp) };
      }
    };
    const moved = (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) {
        return;
      }
      const was = drag.at.pulling;
      const [along, across] = alongOf(pointerAt(event), toward);
      const [at, pulls] = pullDragged(drag.at, along, across, event.timeStamp, toward);
      drag = { ...drag, at };
      if (!was && at.pulling) {
        element.setPointerCapture(event.pointerId);
      }
      pulls.forEach(onpull);
    };
    const lifted = (event: PointerEvent) => {
      if (drag?.id === event.pointerId) {
        pullLifted(drag.at, event.type === "pointercancel", event.timeStamp).forEach(onpull);
        drag = undefined;
      }
    };
    element.addEventListener("pointerdown", pressed);
    element.addEventListener("pointermove", moved);
    element.addEventListener("pointerup", lifted);
    element.addEventListener("pointercancel", lifted);
    return () => {
      // A sheet that unmounts at pull 0 goes in the middle of the drag that
      // shut it. Without this end its holder stays, and no edge pulls it again.
      if (drag?.at.pulling) {
        pullLifted(drag.at, false, performance.now()).forEach(onpull);
        drag = undefined;
      }
      element.removeEventListener("pointerdown", pressed);
      element.removeEventListener("pointermove", moved);
      element.removeEventListener("pointerup", lifted);
      element.removeEventListener("pointercancel", lifted);
    };
  };

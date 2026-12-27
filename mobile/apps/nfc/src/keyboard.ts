import { deskArea, rectOf } from "@domicile-svelte/svelte";
import type { Attachment } from "svelte/attachments";

/**
 * Keep a form whole above the on-screen keyboard while one of its fields has
 * the focus. The phone shell shrinks the app's window for the keyboard, and
 * the engine then scrolls only the caret into view: a submit button beside or
 * below the field stayed under the keyboard (seen on the FP4).
 */
export const aboveKeyboard: Attachment<HTMLFormElement> = (form) => {
  let frame = 0;
  const reveal = () => {
    cancelAnimationFrame(frame);
    // After the engine's own scroll to the caret, which runs on the same resize.
    frame = requestAnimationFrame(() => {
      const field = document.activeElement;
      if (!(field instanceof HTMLElement) || !form.contains(field)) return;
      const fits = rectOf(form).height <= deskArea().height;
      (fits ? form : field).scrollIntoView({ block: "nearest" });
    });
  };
  window.addEventListener("resize", reveal);
  form.addEventListener("focusin", reveal);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", reveal);
    form.removeEventListener("focusin", reveal);
  };
};

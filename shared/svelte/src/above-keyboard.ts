import { deskArea, rectOf } from "./screen";

/** What belongs with a field above the keyboard: its form, or an element marked as its group. */
export const KEYBOARD_GROUP = "[data-keyboard-group], form";

/** What to scroll into view: the field's whole group when it fits the window, else the field alone. */
export const revealed = (groupHeight: number | undefined, windowHeight: number): "group" | "field" =>
  groupHeight !== undefined && groupHeight <= windowHeight ? "group" : "field";

const NOT_TYPED: ReadonlySet<string> = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Whether the on-screen keyboard comes up for `element`. */
const typesIn = (element: Element): element is HTMLElement =>
  (element instanceof HTMLInputElement && !NOT_TYPED.has(element.type)) ||
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLElement && element.isContentEditable);

/**
 * Keep the focused field's group whole above the on-screen keyboard, for the
 * whole document; the answer stops it. The phone shell shrinks an app's
 * window while its keyboard shows, and the engine then scrolls only the caret
 * into view: a submit button beside or below the field stayed under the
 * keyboard (seen on the FP4 with the NFC app's CAN field).
 */
export const keepFieldsAboveKeyboard = (): (() => void) => {
  let frame = 0;
  const reveal = () => {
    cancelAnimationFrame(frame);
    // After the engine's own scroll to the caret, which runs on the same resize.
    frame = requestAnimationFrame(() => {
      const field = document.activeElement;
      if (field === null || !typesIn(field)) {
        return;
      }
      const group = field.closest<HTMLElement>(KEYBOARD_GROUP);
      const shown = group !== null && revealed(rectOf(group).height, deskArea().height) === "group" ? group : field;
      shown.scrollIntoView({ block: "nearest" });
    });
  };
  window.addEventListener("resize", reveal);
  document.addEventListener("focusin", reveal);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", reveal);
    document.removeEventListener("focusin", reveal);
  };
};

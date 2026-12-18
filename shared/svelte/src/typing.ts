import type { Attachment } from "svelte/attachments";

// Chromium's VirtualKeyboard API; TypeScript's DOM types lack it.
type VirtualKeyboard = { show: () => void };
const virtualKeyboard = (): VirtualKeyboard | undefined =>
  (navigator as Navigator & { virtualKeyboard?: VirtualKeyboard }).virtualKeyboard;

/**
 * Focus a field as it mounts, with the on-screen keyboard up: for a field that
 * opens on the person's own press, such as a passphrase. `autofocus` focuses
 * it, but the engine enables an editor only on a tap on the field itself, so
 * the keyboard stayed down (measured on the FP4). Under the manual policy a
 * tap shows it too, as the auto policy would.
 */
export const typeNow: Attachment<HTMLInputElement | HTMLTextAreaElement> = (field) => {
  field.setAttribute("virtualkeyboardpolicy", "manual");
  field.focus();
  virtualKeyboard()?.show();
  const tapped = () => virtualKeyboard()?.show();
  field.addEventListener("pointerdown", tapped);
  return () => field.removeEventListener("pointerdown", tapped);
};

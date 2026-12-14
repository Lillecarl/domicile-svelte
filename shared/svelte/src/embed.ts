/**
 * The engine's embedded views: a `<webview>` draws a page, an `<app>` a
 * native window. Every one is made, or marked, here, with its `Motion`.
 *
 * `resizing`: while a view has it, a new box or scale shows at once, with the
 * page's or client's latest frame at its own size. Without it, the engine
 * holds the whole shell's frame until the page draws at the new box, for up
 * to four frames: 28 ms at 144 Hz, a hitch in any animation
 * (Lillecarl/domicile#69). Clearing it waits once, for the final box. So a
 * view has it exactly while it moves.
 *
 * `asleep`: `visibility: hidden` hides the page without detaching it, so it
 * sleeps as a background tab and keeps its place. A page that wakes works
 * for 80 ms to 1.6 s: the overview opening woke six at once, and the shell's
 * frames reached the screen 40 to 90 ms late. */

import type { Attachment } from "svelte/attachments";

const RESIZING = "resizing";

/** How a view moves. `asleep`: hidden, and its page sleeps; something else draws in its place. */
export type Motion = "settled" | "moving" | "asleep";

/** Gives `view` its motion. */
export const setMotion = (view: HTMLElement, motion: Motion) => {
  view.toggleAttribute(RESIZING, motion === "moving");
  view.style.visibility = motion === "asleep" ? "hidden" : "";
};

/**
 * A `<webview>` with `attributes`, in `motion`. The engine reads them once,
 * when the view connects: Svelte markup cannot promise they are set first.
 */
export const makeWebview = <View extends HTMLElement = HTMLElement>(
  attributes: Readonly<Record<string, string>>,
  motion: Motion = "settled",
): View => {
  const view: HTMLElement = document.createElement("webview");
  for (const [name, value] of Object.entries(attributes)) {
    view.setAttribute(name, value);
  }
  setMotion(view, motion);
  return view as View;
};

/** For `{@attach}` on an `<app>` or a `<webview>`: gives it `motion()`. */
export const marksMotion =
  (motion: () => Motion): Attachment<HTMLElement> =>
  (view) => {
    setMotion(view, motion());
  };

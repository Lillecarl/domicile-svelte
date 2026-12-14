/**
 * The engine's embedded views: a `<webview>` draws a page, an `<app>` a
 * native window. Every one is made, or marked, here.
 *
 * `resizing`: while a view has it, a new box or scale shows at once, with the
 * page's or client's latest frame at its own size. Without it, the engine
 * holds the whole shell's frame until the page draws at the new box, for up
 * to four frames: 28 ms at 144 Hz, a hitch in any animation
 * (Lillecarl/domicile#69). Clearing it waits once, for the final box. So a
 * view has it exactly while it moves.
 */

import type { Attachment } from "svelte/attachments";

const RESIZING = "resizing";

/** Marks `view` as moving, or settled. */
export const setMoving = (view: Element, moving: boolean) => {
  view.toggleAttribute(RESIZING, moving);
};

/**
 * A `<webview>` with `attributes`, moving or not. The engine reads them once,
 * when the view connects: Svelte markup cannot promise they are set first.
 */
export const makeWebview = <View extends HTMLElement = HTMLElement>(
  attributes: Readonly<Record<string, string>>,
  moving = false,
): View => {
  const view: HTMLElement = document.createElement("webview");
  for (const [name, value] of Object.entries(attributes)) {
    view.setAttribute(name, value);
  }
  setMoving(view, moving);
  return view as View;
};

/** For `{@attach}` on an `<app>` or a `<webview>`: marks it while `moving()` says so. */
export const marksMoving =
  (moving: () => boolean): Attachment<Element> =>
  (view) => {
    setMoving(view, moving());
  };

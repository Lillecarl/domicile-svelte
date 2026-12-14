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
 * A page out of the shell's viewport is occluded: the engine throttles it as
 * a background tab. One that comes into view is shown and wakes, and a page
 * that wakes works for 80 ms to 1.6 s (measured: the overview opening woke
 * six at once, and the shell's frames reached the screen 40 to 90 ms late).
 * `visibility: hidden` hides the page without detaching it, so a sweep keeps
 * the views it brings into view hidden until it ends.
 */

import type { Attachment } from "svelte/attachments";

const RESIZING = "resizing";

/**
 * How a view moves. `sweeping` is a motion past many views at once, as the
 * overview opening: a view out of view as it starts stays hidden until it
 * ends, and its page wakes then.
 */
export type Motion = "settled" | "moving" | "sweeping";

/** Whether a view is hidden after its motion goes from `was` to `now`; `seen` is whether it was in view. */
export const hiddenAfter = (was: Motion, now: Motion, seen: boolean | undefined, hidden: boolean): boolean => {
  if (now !== "sweeping") {
    return false;
  }
  return was === "sweeping" ? hidden : seen !== true;
};

type Followed = { motion: Motion; seen: boolean | undefined; hidden: boolean };

// Strong references, swept of views that left the document: an observer
// tells nothing of a view that leaves while it was already out of view.
const followed = new Map<Element, Followed>();
let observer: IntersectionObserver | undefined;

const sweepGone = () => {
  for (const view of followed.keys()) {
    if (!view.isConnected) {
      observer?.unobserve(view);
      followed.delete(view);
    }
  }
};

const follow = (view: Element): Followed => {
  const known = followed.get(view);
  if (known !== undefined) {
    return known;
  }
  sweepGone();
  const state: Followed = { motion: "settled", seen: undefined, hidden: false };
  followed.set(view, state);
  if (typeof IntersectionObserver !== "undefined") {
    // The same geometry the engine reads to occlude a page: the viewport cut
    // by every clipping ancestor.
    observer ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const each = followed.get(entry.target);
        if (each !== undefined) {
          each.seen = entry.isIntersecting;
        }
      }
    });
    observer.observe(view);
  }
  return state;
};

/** Gives `view` its motion. */
export const setMotion = (view: HTMLElement, motion: Motion) => {
  const state = follow(view);
  state.hidden = hiddenAfter(state.motion, motion, state.seen, state.hidden);
  state.motion = motion;
  view.toggleAttribute(RESIZING, motion !== "settled");
  view.style.visibility = state.hidden ? "hidden" : "";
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

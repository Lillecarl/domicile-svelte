import { bottomOf, fixedHost, rectOf, screenOf, Timers, toScreen } from "@domicile-svelte/svelte";
import type { Attachment } from "svelte/attachments";

import { GAP, tipLeft } from "./tip-place";

/** How long the pointer rests on the element before its tip shows, as a browser's tooltip. */
const DELAY_MS = 600;

/** Placement only: the theme's `[role="tooltip"]` rule draws it. */
const STYLE: Partial<CSSStyleDeclaration> = {
  position: "fixed",
  zIndex: "var(--layer-popup)",
  maxWidth: "352px",
};

/**
 * A tooltip the shell draws under `node`, after the pointer rests on it. Not
 * `title`: a browser closes and reopens its tooltip each time `title` changes,
 * and this one's text follows `text` in place while it shows.
 */
export const tip =
  (text: () => string | undefined): Attachment<HTMLElement> =>
  (node) => {
    let box: HTMLDivElement | undefined;
    const timers = new Timers();
    const wait = timers.slot();

    const place = () => {
      if (box === undefined) {
        return;
      }
      const screen = screenOf(node);
      const at = toScreen(screen, rectOf(node));
      box.style.left = `${tipLeft(at.left, at.width, box.offsetWidth, screen.area.width)}px`;
      box.style.top = `${bottomOf(at) + GAP}px`;
    };
    const hide = () => {
      wait.cancel();
      box?.remove();
      box = undefined;
    };
    const show = () => {
      const said = text();
      if (said === undefined || said === "") {
        return;
      }
      box = document.createElement("div");
      box.setAttribute("role", "tooltip");
      Object.assign(box.style, STYLE);
      box.textContent = said;
      fixedHost(node).append(box);
      place();
    };
    const enter = () => {
      wait.start(DELAY_MS, show);
    };

    $effect(() => {
      const said = text();
      node.setAttribute("aria-description", said ?? "");
      if (box !== undefined) {
        if (said === undefined || said === "") {
          hide();
        } else {
          box.textContent = said;
          place();
        }
      }
    });

    node.addEventListener("pointerenter", enter);
    node.addEventListener("pointerleave", hide);
    node.addEventListener("pointerdown", hide);
    return () => {
      node.removeEventListener("pointerenter", enter);
      node.removeEventListener("pointerleave", hide);
      node.removeEventListener("pointerdown", hide);
      hide();
      timers.end();
    };
  };

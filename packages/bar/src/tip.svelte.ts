import { areaOf } from "@domicile-svelte/svelte";
import type { Attachment } from "svelte/attachments";

/** How long the pointer rests on the element before its tip shows, as a browser's tooltip. */
const DELAY_MS = 600;
/** Between the element and its tip, and between the tip and the screen's edge. */
const GAP = 4;

/** As the shell draws a page's tooltip, a little see-through. */
const STYLE: Partial<CSSStyleDeclaration> = {
  position: "fixed",
  zIndex: "40",
  boxSizing: "border-box",
  width: "max-content",
  maxWidth: "352px",
  padding: "5px 9px",
  border: "1px solid var(--ui-border-normal)",
  borderRadius: "6px",
  background: "color-mix(in srgb, var(--ui-global-normal-background) 85%, transparent)",
  color: "var(--ui-global-normal-foreground)",
  font: '12px "Hack Nerd Font", monospace',
  whiteSpace: "pre-line",
  boxShadow: "0 4px 16px #0008",
  pointerEvents: "none",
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
    let wait: ReturnType<typeof setTimeout> | undefined;

    const place = () => {
      if (box === undefined) {
        return;
      }
      const area = areaOf(node);
      const at = node.getBoundingClientRect();
      const left = Math.max(GAP, Math.min(at.left - area.left, area.width - box.offsetWidth - GAP));
      box.style.left = `${left}px`;
      box.style.top = `${at.bottom - area.top + GAP}px`;
    };
    const hide = () => {
      clearTimeout(wait);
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
      // In the item's screen, which places what is fixed in it.
      (node.closest("[data-screen]") ?? document.body).append(box);
      place();
    };
    const enter = () => {
      clearTimeout(wait);
      wait = setTimeout(show, DELAY_MS);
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
    };
  };

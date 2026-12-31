import type { Domicile, Shell } from "@domicile-desktop/sdk/shell";
import { type Component, createContext, mount } from "svelte";
import { Retained, setRetained } from "./retained.svelte";
import { touchPresses } from "./touch-press";

const [getDomicile, setDomicile, hasDomicile] = createContext<Domicile>();

/** The desktop API, for any component under {@link mountShell}'s root. */
export const useDomicile = (): Domicile => {
  if (!hasDomicile()) {
    throw new Error("useDomicile called outside a shell mounted with mountShell");
  }
  return getDomicile();
};

/**
 * A domicile `Shell` that mounts `root` with the desktop and the shell's
 * retained values in context.
 *
 * It mounts into a container of its own: domicile reports load errors by
 * appending to the page's `root`.
 */
export const mountShell =
  (root: Component, start?: (domicile: Domicile) => void): Shell =>
  (page, domicile) => {
    const target = document.createElement("div");
    page.append(target);
    const retained = new Retained(domicile);
    const shell: Component = (...args) => {
      setDomicile(domicile);
      setRetained(retained);
      return root(...args);
    };
    mount(shell, { target });
    touchPresses();
    start?.(domicile);
  };

/** A box in page pixels. */
export type Area = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };

/**
 * The screen `node` is drawn on: its nearest `[data-screen]`, or the window.
 *
 * A shell that spans several monitors makes each screen a size container, so
 * a `position: fixed` element inside it is placed from that screen's corner,
 * not the page's: subtract `left` and `top` from a page point to place it.
 */
export const areaOf = (node: Element | null | undefined): Area => {
  const screen = node?.closest("[data-screen]");
  if (screen === null || screen === undefined) {
    return { left: 0, top: 0, width: innerWidth, height: innerHeight };
  }
  const { left, top, width, height } = screen.getBoundingClientRect();
  return { left, top, width, height };
};

/** Calls `changed` with `node`'s screen now and each time that screen is resized; returns the stop. */
export const observeArea = (node: Element, changed: (area: Area) => void): (() => void) => {
  const screen = node.closest("[data-screen]");
  const tell = () => changed(areaOf(node));
  tell();
  if (screen === null) {
    addEventListener("resize", tell);
    return () => removeEventListener("resize", tell);
  }
  const observer = new ResizeObserver(tell);
  observer.observe(screen);
  return () => observer.disconnect();
};

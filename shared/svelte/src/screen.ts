/**
 * The page's own coordinates, read as desk coordinates. The only module that
 * reads a pointer event's position, an element's rect or the window's size:
 * ESLint refuses them anywhere else.
 */
import { innerHeight, innerWidth } from "svelte/reactivity/window";

import { type DeskPoint, type DeskRect, type Screen, deskPoint } from "./coords";

const SCREEN = "[data-screen]";

/** Where a pointer, mouse or touch event happened. */
export const pointerAt = ({ clientX, clientY }: { clientX: number; clientY: number }): DeskPoint =>
  deskPoint({ x: clientX, y: clientY });

/** Where `element` is drawn. */
export const rectOf = (element: Element): DeskRect => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left, top, width, height } as DeskRect;
};

/** The whole desk: the page. Reactive in a `$derived` or `$effect`. */
export const deskArea = (): DeskRect =>
  ({ left: 0, top: 0, width: innerWidth.current ?? 0, height: innerHeight.current ?? 0 }) as DeskRect;

/** The screen `element` is drawn on: its nearest `[data-screen]`, or the whole page. */
export const screenOf = (element: Element | null | undefined): Screen => {
  const screen = element?.closest(SCREEN);
  return { area: screen === null || screen === undefined ? deskArea() : rectOf(screen) };
};

/**
 * Calls `changed` with `element`'s screen now and each time it may have moved
 * or resized; returns the stop. A display moved on the desk changes the
 * page's size, not always its screen's.
 */
export const observeScreen = (element: Element, changed: (screen: Screen) => void): (() => void) => {
  const screen = element.closest(SCREEN);
  const tell = () => changed(screenOf(element));
  tell();
  addEventListener("resize", tell);
  const observer = new ResizeObserver(tell);
  if (screen !== null) {
    observer.observe(screen);
  }
  return () => {
    removeEventListener("resize", tell);
    observer.disconnect();
  };
};

/** Where to append an element fixed in `element`'s screen. */
export const fixedHost = (element: Element): Element => element.closest(SCREEN) ?? document.body;

/** The topmost element at `at`. */
export const elementAt = (at: DeskPoint): Element | null => document.elementFromPoint(at.x, at.y);

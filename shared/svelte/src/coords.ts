/**
 * Coordinates on a desk of several screens, typed by the space they are in.
 *
 * The shell is one page over the whole desk. A pointer event, an element's
 * rect and the engine's rects (displays, windows, a frozen desk) are all in
 * desk coordinates. Each screen is a `contain: layout` box at its display's
 * place, so an element `position: fixed` inside it is placed in screen
 * coordinates, from that screen's corner. A desk number written into a
 * screen's `left` lands the screen's offset away from where it belongs.
 *
 * The brands keep the two apart: a value comes from `./screen` or from a
 * constructor here, and `toScreen`/`toDesk` are the only ways across.
 */

declare const space: unique symbol;
type In<S extends string, T> = T & { readonly [space]: S };

export type Point = { readonly x: number; readonly y: number };
export type Rect = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };

export type DeskPoint = In<"desk", Point>;
export type DeskRect = In<"desk", Rect>;
export type ScreenPoint = In<"screen", Point>;
export type ScreenRect = In<"screen", Rect>;

/** A screen: where its box lies on the desk. */
export type Screen = { readonly area: DeskRect };

/** A point the engine reads out on the desk, such as the pointer. */
export const deskPoint = ({ x, y }: Point): DeskPoint => ({ x, y }) as DeskPoint;

/** A rect the engine reads out on the desk: a display, a window, a monitor's area. */
export const deskRect = ({ x, y, width, height }: Point & { width: number; height: number }): DeskRect =>
  ({ left: x, top: y, width, height }) as DeskRect;

/** A rect the engine gives as a corner and a size, such as a frozen desk's. */
export const deskRectAt = (position: readonly [number, number], size: readonly [number, number]): DeskRect =>
  ({ left: position[0], top: position[1], width: size[0], height: size[1] }) as DeskRect;

/** The whole of `screen`, in its own coordinates. */
export const screenBounds = ({ area }: Screen): ScreenRect =>
  ({ left: 0, top: 0, width: area.width, height: area.height }) as ScreenRect;

/** Where a desk point or rect is in `screen`, to place an element fixed in it. */
export function toScreen(screen: Screen, at: DeskPoint): ScreenPoint;
export function toScreen(screen: Screen, at: DeskRect): ScreenRect;
export function toScreen({ area }: Screen, at: DeskPoint | DeskRect): ScreenPoint | ScreenRect {
  return "x" in at
    ? ({ x: at.x - area.left, y: at.y - area.top } as ScreenPoint)
    : ({ left: at.left - area.left, top: at.top - area.top, width: at.width, height: at.height } as ScreenRect);
}

/** Where a point or rect in `screen` is on the desk. */
export function toDesk(screen: Screen, at: ScreenPoint): DeskPoint;
export function toDesk(screen: Screen, at: ScreenRect): DeskRect;
export function toDesk({ area }: Screen, at: ScreenPoint | ScreenRect): DeskPoint | DeskRect {
  return "x" in at
    ? ({ x: at.x + area.left, y: at.y + area.top } as DeskPoint)
    : ({ left: at.left + area.left, top: at.top + area.top, width: at.width, height: at.height } as DeskRect);
}

/**
 * Where `at` is inside `outer`, from `outer`'s corner: an element's own
 * coordinates, which belong to no screen. Both in the same space.
 */
export function offsetIn(outer: DeskRect, at: DeskPoint): Point;
export function offsetIn(outer: DeskRect, at: DeskRect): Rect;
export function offsetIn(outer: ScreenRect, at: ScreenPoint): Point;
export function offsetIn(outer: ScreenRect, at: ScreenRect): Rect;
export function offsetIn(outer: Rect, at: Point | Rect): Point | Rect {
  return "x" in at
    ? { x: at.x - outer.left, y: at.y - outer.top }
    : { left: at.left - outer.left, top: at.top - outer.top, width: at.width, height: at.height };
}

/** The point `offset` from `outer`'s corner, such as a page's own point inside its element. */
export function atOffset(outer: DeskRect, offset: Point): DeskPoint;
export function atOffset(outer: ScreenRect, offset: Point): ScreenPoint;
export function atOffset(outer: Rect, { x, y }: Point): Point {
  return { x: outer.left + x, y: outer.top + y };
}

/** Where a menu under `rect` starts. */
export function bottomLeftOf(rect: DeskRect): DeskPoint;
export function bottomLeftOf(rect: ScreenRect): ScreenPoint;
export function bottomLeftOf(rect: Rect): Point {
  return { x: rect.left, y: bottomOf(rect) };
}

/** How far `to` is from `from`: a move, which belongs to no space. Both in the same space. */
export function between(from: DeskPoint, to: DeskPoint): Point;
export function between(from: ScreenPoint, to: ScreenPoint): Point;
export function between(from: Point, to: Point): Point {
  return { x: to.x - from.x, y: to.y - from.y };
}

export const rightOf = ({ left, width }: Rect): number => left + width;
export const bottomOf = ({ top, height }: Rect): number => top + height;

/** Whether `at` is in `rect`, its far edges excluded. Both in the same space. */
export function contains(rect: DeskRect, at: DeskPoint): boolean;
export function contains(rect: ScreenRect, at: ScreenPoint): boolean;
export function contains(rect: Rect, { x, y }: Point): boolean {
  return x >= rect.left && x < rightOf(rect) && y >= rect.top && y < bottomOf(rect);
}

/** The part of `rect` inside `clip`, empty when they do not meet. Both in the same space. */
export function clipped(rect: DeskRect, clip: DeskRect): DeskRect;
export function clipped(rect: ScreenRect, clip: ScreenRect): ScreenRect;
export function clipped(rect: Rect, clip: Rect): Rect {
  const left = Math.max(rect.left, clip.left);
  const top = Math.max(rect.top, clip.top);
  return {
    left,
    top,
    width: Math.max(0, Math.min(rightOf(rect), rightOf(clip)) - left),
    height: Math.max(0, Math.min(bottomOf(rect), bottomOf(clip)) - top),
  };
}

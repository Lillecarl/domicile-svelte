/**
 * Floating windows: which float, how big each is, and how far a Meta drag
 * moved it from the middle of its screen's room.
 */

import { SvelteMap } from "svelte/reactivity";

import type { Box } from "./columns";
import { floatSize, resized } from "./floating";
import type { Size } from "./overview";

type Point = { x: number; y: number };

// What of a floating window stays in the view, however far it is dragged.
const FLOAT_SHOWS = 48;

export type FloatsOf = {
  /** Whether a window floats when it opens, before anyone chooses. */
  opens: (key: string) => boolean;
  /** The size a window or page asks for, if it asks for one. */
  wanted: (key: string) => Partial<Size> | undefined;
  /** The room of the screen a window is on, in page pixels. */
  roomOf: (key: string) => Box;
  /** Where a window floats: its screen's room, and its workspace's row's top in it. */
  placeOf: (key: string) => { room: Box; y: number };
};

export class Floats {
  readonly #of: FloatsOf;
  // `choose`'s choice for a window, over how it opened.
  readonly #chosen = new SvelteMap<string, boolean>();
  // Once toggled or resized; else the size its window asks.
  readonly #sizes = new SvelteMap<string, Size>();
  readonly #moves = new SvelteMap<string, Point>();
  // The size each window first asked for. A client's later commits answer the
  // size the shell gave it, so reading them again chases its own redraws.
  readonly #asked = new Map<string, Partial<Size>>();

  constructor(of: FloatsOf) {
    this.#of = of;
  }

  isFloating(key: string): boolean {
    return this.#chosen.get(key) ?? this.#of.opens(key);
  }

  /** Float `key`, at `tile`'s size if it was tiled, or tile it again. */
  choose(key: string, floating: boolean, tile: Size | undefined) {
    if (floating && !this.isFloating(key)) {
      this.#sizes.set(key, floatSize(tile, this.#room(key)));
      this.#moves.delete(key);
    }
    this.#chosen.set(key, floating);
  }

  sizeOf(key: string): Size {
    return this.#sizes.get(key) ?? floatSize(this.#wanted(key), this.#room(key));
  }

  movedOf(key: string): Point {
    return this.#moves.get(key) ?? { x: 0, y: 0 };
  }

  /** Where `key` is `moved` from the middle, kept in the view; in page pixels, in its screen's room. */
  place(key: string, moved: Point): { box: Box; kept: Point } {
    const { width: w, height: h } = this.sizeOf(key);
    const { room, y } = this.#of.placeOf(key);
    const within = (offset: number, size: number, room: number) => {
      const middle = (room - size) / 2;
      return Math.min(Math.max(middle + offset, FLOAT_SHOWS - size), room - FLOAT_SHOWS) - middle;
    };
    const kept = { x: within(moved.x, w, room.width), y: within(moved.y, h, room.height) };
    return {
      box: {
        x: room.x + (room.width - w) / 2 + kept.x,
        y: room.y + y + (room.height - h) / 2 + kept.y,
        width: w,
        height: h,
      },
      kept,
    };
  }

  box(key: string): Box {
    return this.place(key, this.movedOf(key)).box;
  }

  /** Moves `key` by a drag's `by`, kept in the view. */
  moveBy(key: string, by: Point) {
    const was = this.movedOf(key);
    this.#moves.set(key, this.place(key, { x: was.x + by.x, y: was.y + by.y }).kept);
  }

  /**
   * Resizes `key` from its bottom right corner by a drag's `by`, from the size
   * and move it had when the drag began. Its top left stays.
   */
  resize(key: string, from: { size: Size; moved: Point }, by: Point) {
    const size = resized(from.size, by, this.#room(key));
    this.#sizes.set(key, size);
    // The box is placed from the middle.
    this.#moves.set(key, {
      x: from.moved.x + (size.width - from.size.width) / 2,
      y: from.moved.y + (size.height - from.size.height) / 2,
    });
  }

  /** What it holds of `from` is now `to`'s, unless `to` holds its own. */
  rename(from: string, to: string) {
    for (const map of [this.#chosen, this.#sizes, this.#moves, this.#asked] as Map<string, unknown>[]) {
      const value = map.get(from);
      map.delete(from);
      if (value !== undefined && !map.has(to)) {
        map.set(to, value);
      }
    }
  }

  /** Forgets what it holds of windows not in `open`. */
  keepOnly(open: ReadonlySet<string>) {
    for (const map of [this.#chosen, this.#sizes, this.#moves, this.#asked]) {
      for (const key of [...map.keys()]) {
        if (!open.has(key)) {
          map.delete(key);
        }
      }
    }
  }

  #wanted(key: string): Partial<Size> | undefined {
    const asked = this.#asked.get(key);
    if (asked !== undefined) {
      return asked;
    }
    const wanted = this.#of.wanted(key);
    if (wanted?.width !== undefined || wanted?.height !== undefined) {
      this.#asked.set(key, { ...wanted });
    }
    return wanted;
  }

  #room(key: string): Size {
    const { width, height } = this.#of.roomOf(key);
    return { width, height };
  }
}

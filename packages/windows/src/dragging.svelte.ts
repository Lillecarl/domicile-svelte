/**
 * Windows dragged by the pointer: in the overview with the left button, and
 * outside it with Meta held, where a float moves freely and Meta and the right
 * button resize it from its bottom right corner.
 */

import type { Floats } from "./floats.svelte";
import type { Drop, Size } from "./overview";

type Point = { x: number; y: number };
/** Where a window goes: beside another, parked, or into an empty workspace by its id. */
export type Target = Drop | "park" | number;

export type DragHost = {
  overview: () => boolean;
  /** How small the overview draws the windows. */
  zoom: () => number;
  /** Where a point on screen is in the boxes' coordinates. */
  pointIn: (event: MouseEvent) => Point;
  /** The window under a point on screen. */
  keyAt: (event: MouseEvent) => string | undefined;
  isFloating: (key: string) => boolean;
  /** Whether a window has a box to drag: tiled, or parked in the overview. */
  isPlaced: (key: string) => boolean;
  /** Where `key` would go if let go at `at`. */
  targetAt: (key: string, at: Point) => Target | undefined;
  /** Puts `key` at `where`, then calls `done`; nothing moves without a target. */
  drop: (key: string, where: Target | undefined, done: () => void) => void;
  /** Gives the keyboard to a window. */
  activate: (key: string) => void;
  focus: (key: string) => void;
  bring: (key: string) => void;
  /** A press on no window in the overview: shows the workspace there and closes it. */
  leave: (event: PointerEvent) => void;
  /** Takes the pointer for the view outside the overview, if it is there. */
  capture: (pointerId: number) => boolean;
};

// How far the pointer moves, on screen, before a press becomes a drag.
const DRAG_AFTER = 8;

export class Dragging {
  /** The window dragged, from where and by how much, in the boxes' coordinates. */
  drag = $state<{ key: string; from: Point; by: Point }>();
  dropping = $state<Target>();
  #pressed: { key: string | undefined; from: Point } | undefined;
  #sizing: { key: string; from: Point; size: Size; moved: Point } | undefined;
  readonly #host: DragHost;
  readonly #floats: Floats;

  /** Construct while a component starts: a drag ends when the overview closes some other way. */
  constructor(host: DragHost, floats: Floats) {
    this.#host = host;
    this.#floats = floats;
    $effect(() => {
      if (!host.overview()) {
        this.cancel();
      }
    });
  }

  /** Lets go of the press and any drag. */
  cancel() {
    this.#pressed = undefined;
    this.drag = undefined;
    this.dropping = undefined;
  }

  /** A press in the overview. */
  press = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (event.button === 0) {
      event.currentTarget.setPointerCapture(event.pointerId);
      this.#pressed = { key: this.#host.keyAt(event), from: this.#host.pointIn(event) };
    }
  };

  move = (event: PointerEvent) => {
    const host = this.#host;
    const sizing = this.#sizing;
    if (sizing !== undefined) {
      const at = host.pointIn(event);
      this.#floats.resize(sizing.key, sizing, { x: at.x - sizing.from.x, y: at.y - sizing.from.y });
      return;
    }
    const pressed = this.#pressed;
    const key = pressed?.key;
    if (pressed === undefined || key === undefined) {
      return;
    }
    const overview = host.overview();
    const at = host.pointIn(event);
    const by = { x: at.x - pressed.from.x, y: at.y - pressed.from.y };
    const far = this.drag !== undefined || Math.hypot(by.x, by.y) * (overview ? host.zoom() : 1) >= DRAG_AFTER;
    if (!overview && host.isFloating(key)) {
      // Free, with nowhere to drop: it stays where it is let go.
      if (far) {
        this.drag = { key, from: pressed.from, by };
      }
      return;
    }
    if (!host.isPlaced(key)) {
      return;
    }
    if (far) {
      this.drag = { key, from: pressed.from, by };
      this.dropping = host.targetAt(key, at);
    }
  };

  #drop(key: string) {
    this.#host.drop(key, this.dropping, () => {
      this.drag = undefined;
      this.dropping = undefined;
    });
  }

  /** A release in the overview. */
  release = (event: PointerEvent) => {
    const { key } = this.#pressed ?? {};
    this.#pressed = undefined;
    if (this.drag !== undefined) {
      this.#drop(this.drag.key);
    } else if (key === undefined) {
      this.#host.leave(event);
    } else {
      this.#host.bring(key);
    }
  };

  /** A press outside the overview, which Meta turns into a drag. */
  metaPress = (event: PointerEvent) => {
    const host = this.#host;
    const overview = host.overview();
    if (!overview && event.button === 2 && event.metaKey) {
      const key = host.keyAt(event);
      if (key !== undefined && host.isFloating(key) && host.capture(event.pointerId)) {
        event.preventDefault();
        event.stopPropagation();
        this.#sizing = {
          key,
          from: host.pointIn(event),
          size: this.#floats.sizeOf(key),
          moved: this.#floats.movedOf(key),
        };
        return;
      }
    }
    const key = overview || event.button !== 0 || !event.metaKey ? undefined : host.keyAt(event);
    if (key !== undefined && host.capture(event.pointerId)) {
      event.preventDefault();
      event.stopPropagation();
      this.#pressed = { key, from: host.pointIn(event) };
    }
  };

  /** A release outside the overview. */
  metaRelease = () => {
    if (this.#sizing !== undefined) {
      this.#sizing = undefined;
      return;
    }
    if (this.#host.overview() || this.#pressed === undefined) {
      return;
    }
    const { key } = this.#pressed;
    this.#pressed = undefined;
    const { drag } = this;
    if (drag !== undefined && this.#host.isFloating(drag.key)) {
      this.#floats.moveBy(drag.key, drag.by);
      this.#host.activate(drag.key);
      this.drag = undefined;
    } else if (drag !== undefined) {
      this.#drop(drag.key);
    } else if (key !== undefined) {
      this.#host.focus(key);
    }
  };

  /** The pointer lost outside the overview. */
  metaCancel = () => {
    this.#sizing = undefined;
    if (!this.#host.overview()) {
      this.cancel();
    }
  };
}

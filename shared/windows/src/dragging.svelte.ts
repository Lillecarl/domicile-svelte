/**
 * Windows dragged by the pointer: in the overview with the left button, and
 * outside it with Meta held, where a float moves freely and Meta and the right
 * button resize it from its bottom right corner. The rules live in
 * `drag-phase.ts`; this class feeds it events and runs what it asks.
 */

import { untrack } from "svelte";

import * as P from "./drag-phase";
import type { Floats } from "./floats.svelte";

export type { Target } from "./drag-phase";

export type DragHost = {
  overview: () => boolean;
  /** How small the overview draws the windows. */
  zoom: () => number;
  /** Where a point on screen is in the boxes' coordinates. */
  pointIn: (event: MouseEvent) => P.Point;
  /** The window under a point on screen. */
  keyAt: (event: MouseEvent) => string | undefined;
  isFloating: (key: string) => boolean;
  /** Whether a window has a box to drag: tiled, or parked in the overview. */
  isPlaced: (key: string) => boolean;
  /** Where `key` would go if let go at `at`. */
  targetAt: (key: string, at: P.Point) => P.Target | undefined;
  /** Puts `key` at `where`, then calls `done`. */
  drop: (key: string, where: P.Target, done: () => void) => void;
  /** Gives the keyboard to a window. */
  activate: (key: string) => void;
  focus: (key: string) => void;
  bring: (key: string) => void;
  /** A press on no window in the overview: shows the workspace there and closes it. */
  leave: (event: PointerEvent) => void;
  /** Takes the pointer for the view outside the overview, if it is there. */
  capture: (pointerId: number) => boolean;
};

export class Dragging {
  #phase = $state.raw<P.Phase>(P.IDLE);
  readonly #host: DragHost;
  readonly #floats: Floats;

  /** Construct while a component starts: the overview opening or closing ends any hold. */
  constructor(host: DragHost, floats: Floats) {
    this.#host = host;
    this.#floats = floats;
    $effect.pre(() => {
      host.overview();
      untrack(() => {
        this.#phase = P.switched(this.#phase);
      });
    });
  }

  /** The window drawn off its place, and by how much. */
  get drag(): { key: string; by: P.Point } | undefined {
    return P.shifted(this.#phase);
  }

  /** The float the pointer resizes. */
  get sizing(): string | undefined {
    return this.#phase.kind === "sizing" ? this.#phase.key : undefined;
  }

  /** Where the window drawn off its place would go. */
  get dropping(): P.Target | undefined {
    return P.aimed(this.#phase);
  }

  #look = (): P.Look => ({
    zoom: this.#host.zoom(),
    isFloating: this.#host.isFloating,
    isPlaced: this.#host.isPlaced,
    targetAt: this.#host.targetAt,
  });

  #release(event: PointerEvent, origin: P.Origin) {
    const [phase, effect] = P.released(this.#phase, origin);
    this.#phase = phase;
    const host = this.#host;
    switch (effect.kind) {
      case "none":
        return;
      case "drop":
        host.drop(effect.key, effect.target, () => {
          this.#phase = P.landed(this.#phase, phase);
        });
        return;
      case "place":
        this.#floats.moveBy(effect.key, effect.by);
        host.activate(effect.key);
        return;
      case "bring":
        host.bring(effect.key);
        return;
      case "focus":
        host.focus(effect.key);
        return;
      case "leave":
        host.leave(event);
        return;
    }
  }

  /** A press in the overview. */
  press = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (event.button === 0) {
      event.currentTarget.setPointerCapture(event.pointerId);
      this.#phase = P.pressed("overview", this.#host.keyAt(event), this.#host.pointIn(event));
    }
  };

  move = (event: PointerEvent) => {
    const phase = this.#phase;
    const at = this.#host.pointIn(event);
    if (phase.kind === "sizing") {
      this.#floats.resize(phase.key, phase, { x: at.x - phase.from.x, y: at.y - phase.from.y });
      return;
    }
    this.#phase = P.moved(phase, at, this.#look());
  };

  /** A release in the overview. */
  release = (event: PointerEvent) => this.#release(event, "overview");

  /** The pointer lost in the overview. */
  cancel = () => {
    this.#phase = P.cancelled(this.#phase, "overview");
  };

  /** A press outside the overview, which Meta turns into a drag. */
  metaPress = (event: PointerEvent) => {
    const host = this.#host;
    if (host.overview() || !event.metaKey || (event.button !== 0 && event.button !== 2)) {
      return;
    }
    const key = host.keyAt(event);
    if (key === undefined) {
      return;
    }
    const sizing = event.button === 2;
    if ((sizing && !host.isFloating(key)) || !host.capture(event.pointerId)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const from = host.pointIn(event);
    this.#phase = sizing
      ? P.sized(key, from, this.#floats.sizeOf(key), this.#floats.movedOf(key))
      : P.pressed("meta", key, from);
  };

  /** A release outside the overview. */
  metaRelease = (event: PointerEvent) => this.#release(event, "meta");

  /** The pointer lost outside the overview. */
  metaCancel = () => {
    this.#phase = P.cancelled(this.#phase, "meta");
  };
}

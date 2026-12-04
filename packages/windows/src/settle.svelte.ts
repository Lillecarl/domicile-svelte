/**
 * Tiles settle as manganese's windows do (useSettling in domicile): a tile
 * takes its new box at once, so its client is asked for the new size at once,
 * and the engine holds the page's frame until the client draws at it. The tile
 * is then drawn where it was, with `transform`, and eased into the new box.
 * Only the transform animates, never the layout, so the client is configured
 * once per change.
 *
 * Where it was is where it was drawn, read before the DOM updates: mid-way
 * through a settle when a new one interrupts it, so nothing jumps.
 *
 * A resized window crossfades as niri's do: a still of it at its old size
 * covers it, scaled with the tile, and fades out as the tile settles. The
 * scale stretches the client's new drawing up to twice over; under the still,
 * it shows only as the scale nears 1.
 */

import { MediaQuery, SvelteMap } from "svelte/reactivity";

export const SETTLE_CURVE = "cubic-bezier(0.2, 0, 0, 1)";

/**
 * The `inset()` that shows only `room` of a tile whose box is `box` and which
 * is drawn moved by `x`, `y` and scaled by `scaleX`, `scaleY` from its corner.
 * `room` and `box` are in the same pixels.
 */
type Rect = Pick<DOMRectReadOnly, "top" | "left" | "bottom" | "right" | "width" | "height">;

export function roomInset(room: Rect, box: Rect, x: number, y: number, scaleX: number, scaleY: number): string {
  const top = (room.top - box.top - y) / scaleY;
  const left = (room.left - box.left - x) / scaleX;
  const bottom = box.height - (room.bottom - box.top - y) / scaleY;
  const right = box.width - (room.right - box.left - x) / scaleX;
  return `inset(${top}px ${right}px ${bottom}px ${left}px)`;
}

// A still slower than this is not worth holding the change for.
const STILL_WAIT_MS = 150;

export class Settling {
  /** Each tile's element, by window key; `bind:this` sets a gone one's to null. */
  readonly tiles: Record<string, HTMLElement | null> = {};
  readonly stillImages: Record<string, HTMLImageElement | null> = {};
  /** The still covering each resizing window, as a URL. */
  readonly stills = new SvelteMap<string, string>();
  readonly #reducedMotion = new MediaQuery("prefers-reduced-motion: reduce");
  readonly #duration: () => number;
  #drawnBefore = new Map<string, DOMRect>();
  /** Counts measurements, for the effect that eases after each. */
  measured = $state(0);
  // While a gesture moves things: `follow` eases nothing, so they stay under
  // the fingers; `hold` eases paused, for the gesture to move along.
  #gesture = $state<"follow" | "hold">();
  #held: Animation[] = [];

  /** `duration` is how long a settle takes, in milliseconds. */
  constructor(duration: () => number) {
    this.#duration = duration;
  }

  /** Whether things jump to where they go, as the user asked. */
  get still(): boolean {
    return this.#reducedMotion.current;
  }

  /** A CSS `transition` of `property` as a settle eases; none while a gesture moves things. */
  transition(property: string): string {
    return this.still || this.#gesture !== undefined ? "none" : `${property} ${this.#duration()}ms ${SETTLE_CURVE}`;
  }

  /** Whether a gesture moves things. */
  get gesturing(): boolean {
    return this.#gesture !== undefined;
  }

  /** Eases nothing until `stop`: a gesture moves the tiles itself. */
  follow() {
    this.#gesture = "follow";
  }

  /** Holds the eases that follow paused where they start, until `stop`; `seek` moves them along. */
  hold() {
    this.#gesture = "hold";
    this.#held = [];
  }

  /** Holds `animation` with the eases. */
  adopt(animation: Animation) {
    animation.pause();
    animation.currentTime = 0;
    this.#held.push(animation);
  }

  /** While eases are held: holds `element` moving through `keyframes` with them. */
  holdAlong(element: Element, keyframes: Keyframe[]) {
    if (this.#gesture === "hold") {
      this.adopt(element.animate(keyframes, { duration: this.#duration(), easing: "linear", fill: "both" }));
    }
  }

  /** Moves the held eases to `progress` of the way, from 0 to 1. */
  seek(progress: number) {
    const at = Math.max(0, Math.min(1, progress)) * this.#duration();
    for (const animation of this.#held) {
      animation.currentTime = at;
    }
  }

  /** Plays the held eases out, to their end or `back` to their start; they hold there until `stop`. */
  async finish(back: boolean): Promise<void> {
    await Promise.all(
      this.#held.map((animation) => {
        if (back) {
          animation.reverse();
        } else {
          animation.play();
        }
        return animation.finished.then(
          () => undefined,
          () => undefined,
        );
      }),
    );
  }

  /** Ends the gesture: what it held goes, and things ease on their own again. */
  stop() {
    for (const animation of this.#held) {
      animation.cancel();
    }
    this.#held = [];
    this.#gesture = undefined;
  }

  /**
   * Covers each of `keys` with a still from `preview` before a change resizes
   * them. A still decoded late is not waited for.
   */
  async coverResized(keys: readonly string[], preview: (key: string) => Promise<string | undefined> | undefined) {
    if (this.still) {
      return;
    }
    const taken = await Promise.all(keys.map(async (key) => [key, await this.#decoded(preview(key))] as const));
    for (const [key, still] of taken) {
      if (still !== undefined) {
        this.stills.set(key, still);
      }
    }
  }

  // Decoded before it is shown, so its first frame has it.
  #decoded(taking: Promise<string | undefined> | undefined): Promise<string | undefined> {
    if (taking === undefined) {
      return Promise.resolve(undefined);
    }
    const decoded = taking.then(async (still) => {
      if (still !== undefined) {
        const image = new Image();
        image.src = still;
        await image.decode();
      }
      return still;
    });
    const late = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), STILL_WAIT_MS));
    return Promise.race([decoded, late]);
  }

  /** Where each tile is drawn now; call before the DOM takes new boxes. */
  measure() {
    this.#drawnBefore = new Map();
    for (const [key, tile] of Object.entries(this.tiles)) {
      if (tile !== null) {
        this.#drawnBefore.set(key, tile.getBoundingClientRect());
      }
    }
    this.measured += 1;
  }

  /**
   * Eases each tile from where `measure` found it into its box now. `drawn` is
   * how many screen pixels a strip pixel takes: rects are on the screen, and a
   * tile moves in the strip's own pixels, which the overview draws smaller.
   */
  ease(drawn: number, roomOf: (key: string) => DOMRect | undefined = () => undefined) {
    if (this.still) {
      return;
    }
    const holding = this.#gesture === "hold";
    for (const [key, tile] of Object.entries(this.tiles)) {
      if (this.#gesture === "follow") {
        for (const running of tile?.getAnimations() ?? []) {
          running.cancel();
        }
        continue;
      }
      const before = this.#drawnBefore.get(key);
      if (tile === null || before === undefined || before.width === 0 || before.height === 0) {
        this.stills.delete(key);
        continue;
      }
      this.#fadeStill(key);
      for (const running of tile.getAnimations()) {
        running.cancel();
      }
      const after = tile.getBoundingClientRect();
      if (after.width === 0 || after.height === 0) {
        continue;
      }
      const x = (before.left - after.left) / drawn;
      const y = (before.top - after.top) / drawn;
      const scaleX = before.width / after.width;
      const scaleY = before.height / after.height;
      if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(scaleX - 1) < 0.001 && Math.abs(scaleY - 1) < 0.001) {
        continue;
      }
      const from: Keyframe = { transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` };
      const to: Keyframe = { transform: "none" };
      // A tile's clip is in its own pixels, so the transform carries it: the
      // clip of its new box, drawn where it was, lets a tile sliding in from
      // past its screen's edge show on the screen beside. Each frame's clip
      // is the room seen from where the tile is drawn then.
      const room = roomOf(key);
      if (room !== undefined) {
        from.clipPath = roomInset(room, after, x, y, scaleX, scaleY);
        to.clipPath = roomInset(room, after, 0, 0, 1, 1);
      }
      const animation = tile.animate(
        [from, to],
        holding
          ? { duration: this.#duration(), easing: "linear", fill: "both" }
          : { duration: this.#duration(), easing: SETTLE_CURVE },
      );
      if (holding) {
        this.adopt(animation);
      }
    }
  }

  #fadeStill(key: string) {
    const still = this.stills.get(key);
    const image = this.stillImages[key];
    if (still === undefined || image === undefined || image === null || image.getAnimations().length > 0) {
      return;
    }
    const fading = image.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: this.#duration(),
      easing: SETTLE_CURVE,
      fill: "forwards",
    });
    fading.onfinish = () => {
      if (this.stills.get(key) === still) {
        this.stills.delete(key);
      }
    };
  }
}

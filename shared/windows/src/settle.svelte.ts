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

import { type DeskRect, rectOf, reducedMotion, sleep } from "@domicile-svelte/svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";

export const SETTLE_CURVE = "cubic-bezier(0.2, 0, 0, 1)";

// A still slower than this is not worth holding the change for.
const STILL_WAIT_MS = 150;

export class Settling {
  /** Each tile's element, by window key; `bind:this` sets a gone one's to null. */
  readonly tiles: Record<string, HTMLElement | null> = {};
  /** What else the strip draws that eases with the tiles, as an empty workspace's outline. */
  readonly riders: Record<string, HTMLElement | null> = {};
  readonly stillImages: Record<string, HTMLImageElement | null> = {};
  /** The still covering each resizing window, as a URL. */
  readonly stills = new SvelteMap<string, string>();
  readonly #duration: () => number;
  readonly #along: (key: string) => readonly string[];
  #drawnBefore = new Map<string, DeskRect>();
  /** Counts measurements, for the effect that eases after each. */
  measured = $state(0);
  // While a gesture moves things: `follow` eases nothing, so they stay under
  // the fingers; `hold` eases paused, for the gesture to move along.
  #gesture = $state<"follow" | "hold">();
  #held: Animation[] = [];
  // Each easing tile's latest ease: one that ends after a newer one started
  // ends nothing.
  readonly #easing = new Map<string, Animation>();
  readonly #moving = new SvelteSet<string>();

  /**
   * `duration` is how long a settle takes, in milliseconds. `along` names
   * what a tile drawn nowhere before moves with, nearest first, as a hidden
   * tab its stack's tab strip: it comes in by the first one's shift, not at
   * its new box at once.
   */
  constructor(duration: () => number, along: (key: string) => readonly string[] = () => []) {
    this.#duration = duration;
    this.#along = along;
  }

  /** Whether things jump to where they go, as the user asked. */
  get still(): boolean {
    return reducedMotion();
  }

  /** A CSS `transition` of `property` as a settle eases; none while a gesture moves things. */
  transition(property: string): string {
    return this.still || this.#gesture !== undefined ? "none" : `${property} ${this.#duration()}ms ${SETTLE_CURVE}`;
  }

  /** Whether `key`'s tile moves: it eases, or a gesture moves things. */
  moving(key: string): boolean {
    return this.#gesture !== undefined || this.#moving.has(key);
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
    const late = sleep(STILL_WAIT_MS).then(() => undefined);
    return Promise.race([decoded, late]);
  }

  #eased(): [string, HTMLElement | null][] {
    return [...Object.entries(this.tiles), ...Object.entries(this.riders)];
  }

  /** Where each tile is drawn now; call before the DOM takes new boxes. */
  measure() {
    this.#drawnBefore = new Map();
    for (const [key, tile] of this.#eased()) {
      if (tile !== null) {
        this.#drawnBefore.set(key, rectOf(tile));
      }
    }
    this.measured += 1;
  }

  /**
   * Eases each tile from where `measure` found it into its box now. `drawn` is
   * how many screen pixels a strip pixel takes: rects are on the screen, and a
   * tile moves in the strip's own pixels, which the overview draws smaller.
   */
  ease(drawn: number) {
    if (this.still) {
      return;
    }
    const holding = this.#gesture === "hold";
    if (this.#gesture === "follow") {
      for (const [, tile] of this.#eased()) {
        for (const running of tile?.getAnimations() ?? []) {
          running.cancel();
        }
      }
      return;
    }
    // Every ease that starts again stops first, before any box is read: a
    // box read under a running ease is where the ease draws it, not its box.
    const easing = this.#eased().filter(
      (entry): entry is [string, HTMLElement] => entry[1] !== null && this.#movable(entry[0]),
    );
    for (const [, tile] of easing) {
      for (const running of tile.getAnimations()) {
        running.cancel();
      }
    }
    for (const [key, tile] of this.#eased()) {
      if (tile === null || !this.#movable(key)) {
        this.stills.delete(key);
      }
    }
    // Every box is read before any ease starts: one read after would see
    // where its ease draws it, and a tile that moves along it would not move.
    const boxes = new Map(easing.map(([key, tile]) => [key, rectOf(tile)]));
    for (const [key, tile] of easing) {
      const after = boxes.get(key);
      const from = after === undefined ? undefined : this.#from(key, after, boxes);
      if (after === undefined || from === undefined) {
        continue;
      }
      this.#fadeStill(key);
      if (after.width === 0 || after.height === 0) {
        continue;
      }
      const x = (from.left - after.left) / drawn;
      const y = (from.top - after.top) / drawn;
      const scaleX = from.width / after.width;
      const scaleY = from.height / after.height;
      if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(scaleX - 1) < 0.001 && Math.abs(scaleY - 1) < 0.001) {
        continue;
      }
      const animation = tile.animate(
        [{ transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` }, { transform: "none" }],
        holding
          ? { duration: this.#duration(), easing: "linear", fill: "both" }
          : { duration: this.#duration(), easing: SETTLE_CURVE },
      );
      if (holding) {
        this.adopt(animation);
      } else {
        this.#follow(key, animation);
      }
    }
  }

  #follow(key: string, animation: Animation) {
    this.#easing.set(key, animation);
    this.#moving.add(key);
    const ended = () => {
      if (this.#easing.get(key) === animation) {
        this.#easing.delete(key);
        this.#moving.delete(key);
      }
    };
    animation.finished.then(ended, ended);
  }

  #drawn(key: string): boolean {
    const before = this.#drawnBefore.get(key);
    return before !== undefined && before.width > 0 && before.height > 0;
  }

  #element(name: string): HTMLElement | null {
    return this.tiles[name] ?? this.riders[name] ?? null;
  }

  // What `key`, drawn nowhere before, moves along with: the first it names
  // that was drawn before.
  #leader(key: string): string | undefined {
    return this.#along(key).find((name) => this.#element(name) !== null && this.#drawn(name));
  }

  // Whether `key` has a place to ease from: its own, or its leader's.
  #movable(key: string): boolean {
    return this.#drawn(key) || this.#leader(key) !== undefined;
  }

  // Where `key` eases from: where it was drawn, or, drawn nowhere, its box
  // shifted as its leader's was. `boxes` holds each easing tile's new box.
  #from(key: string, after: DeskRect, boxes: ReadonlyMap<string, DeskRect>): DeskRect | undefined {
    if (this.#drawn(key)) {
      return this.#drawnBefore.get(key);
    }
    const leader = this.#leader(key);
    const before = leader === undefined ? undefined : this.#drawnBefore.get(leader);
    const now = leader === undefined ? undefined : boxes.get(leader);
    if (before === undefined || now === undefined || now.width === 0 || now.height === 0) {
      return undefined;
    }
    return { ...after, left: after.left + before.left - now.left, top: after.top + before.top - now.top };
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

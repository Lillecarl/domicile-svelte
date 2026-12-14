/**
 * A record of what the shell draws, frame by frame, for an agent to query:
 * every tile's drawn box, the box that cuts it and the box it settles into,
 * with the events between frames. `scripts/trace.py` loads it into DuckDB.
 *
 * One line of JSON per record. Every line has `k`, its kind, and `t`, epoch
 * milliseconds, so a screenshot taken outside the page lines up with it.
 */

/** A box as `[x, y, width, height]`, in page pixels, which are the desk's. */
export type Quad = readonly [number, number, number, number];

export type TileSample = {
  readonly key: string;
  /** Where it is drawn, transforms and animations included. */
  readonly rect: Quad;
  /** The box that cuts it, if one does. */
  readonly clip: Quad | undefined;
  /** The screen it belongs to. */
  readonly screen: string | undefined;
  /** Where it is drawn once it settles, if it shows. */
  readonly target: Quad | undefined;
};

export type FrameSample = {
  /** The layout's state: small values only. */
  readonly state: Readonly<Record<string, string | number | boolean | null>>;
  readonly screens: Readonly<Record<string, Quad>>;
  readonly tiles: readonly TileSample[];
};

type Still = { frames: number; resolve: (after: number) => void; since: number };

/** What drives the trace: a clock in epoch milliseconds, and a call each frame. */
export type Ticks = {
  now: () => number;
  /** Calls `each` once per drawn frame until the returned stop is called. */
  everyFrame: (each: () => void) => () => void;
};

const pageTicks: Ticks = {
  now: () => performance.timeOrigin + performance.now(),
  everyFrame: (each) => {
    let id = requestAnimationFrame(function loop() {
      each();
      id = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(id);
  },
};

// A trace left on stops by itself, so it never fills the page's memory.
const MOST_MS = 120_000;
const MOST_LINES = 400_000;

const round = (value: number) => Math.round(value * 10) / 10;
export const quad = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }): Quad => [
  round(x),
  round(y),
  round(width),
  round(height),
];

/** What a tile's sample reads from the page and the layout. */
export type TileReader = {
  /** An element's drawn box in page pixels, transforms included. */
  readonly rect: (element: Element) => { left: number; top: number; width: number; height: number };
  /** Where a window is drawn once it settles, if it shows. */
  readonly target: (key: string) => { x: number; y: number; width: number; height: number } | undefined;
  readonly screen: (key: string) => string | undefined;
};

const TABS = "tabs:";

/** Each drawn tile's sample. A stack's tab strip, keyed `tabs:<first tab>`, samples on its first tab's screen. */
export const tileSamples = (tiles: Readonly<Record<string, Element | null>>, read: TileReader): TileSample[] => {
  const quadOf = (element: Element): Quad => {
    const { left, top, width, height } = read.rect(element);
    return quad({ x: left, y: top, width, height });
  };
  return Object.entries(tiles).flatMap(([key, element]): TileSample[] => {
    if (element === null) {
      return [];
    }
    const window = key.startsWith(TABS) ? key.slice(TABS.length) : key;
    const cut = element.closest("[data-cuts]");
    const target = key === window ? read.target(window) : undefined;
    return [
      {
        key,
        rect: quadOf(element),
        clip: cut === null ? undefined : quadOf(cut),
        screen: read.screen(window),
        target: target === undefined ? undefined : quad(target),
      },
    ];
  });
};

export class FrameTrace {
  readonly #ticks: Ticks;
  #on = false;
  #sampler: (() => FrameSample) | undefined;
  #stopFrames = () => {};
  #lines: string[] = [];
  #frame = 0;
  #began = 0;
  #limit = MOST_MS;
  #last = "";
  #unchanged = 0;
  #stills: Still[] = [];

  constructor(ticks: Ticks = pageTicks) {
    this.#ticks = ticks;
  }

  /** Whether it records. */
  get on(): boolean {
    return this.#on;
  }

  /** What each frame records: the layout calls this while it is drawn; undefined when it goes. */
  sample(sampler: (() => FrameSample) | undefined) {
    this.#sampler = sampler;
  }

  /** Starts a new trace, dropping one not stopped; it stops itself after `seconds`. */
  start(label = "", seconds = MOST_MS / 1000) {
    this.#lines = [];
    this.#frame = 0;
    this.#began = this.#ticks.now();
    this.#limit = Math.min(seconds * 1000, MOST_MS);
    this.#last = "";
    this.#unchanged = 0;
    this.#stopFrames();
    this.#on = true;
    this.#push({ k: "start", label });
    this.#stopFrames = this.#ticks.everyFrame(() => {
      const sample = this.#sampler?.();
      if (sample !== undefined) {
        this.frame(sample);
      }
    });
  }

  /** Marks a moment, such as the start of an interaction. */
  mark(label: string) {
    if (this.on) {
      this.#push({ k: "mark", label });
    }
  }

  /** Something that happened between frames, such as an action or bounds told to the compositor. */
  event(kind: string, data: Readonly<Record<string, unknown>> = {}) {
    if (this.on) {
      this.#push({ ...data, k: "event", kind });
    }
  }

  /** One drawn frame; the trace's own loop calls it with the sampler's. */
  frame({ state, screens, tiles }: FrameSample) {
    if (!this.on) {
      return;
    }
    const t = this.#ticks.now();
    if (t - this.#began > this.#limit || this.#lines.length > MOST_LINES) {
      this.#push({ k: "limit" });
      this.#halt();
      return;
    }
    this.#frame += 1;
    this.#push({ k: "frame", ...state, screens }, t);
    for (const tile of tiles) {
      this.#push({ k: "tile", ...tile }, t);
    }
    const drawn = JSON.stringify(tiles.map(({ key, rect, clip }) => [key, rect, clip]));
    this.#unchanged = drawn === this.#last ? this.#unchanged + 1 : 0;
    this.#last = drawn;
    this.#stills = this.#stills.filter((still) => {
      if (this.#unchanged < still.frames) {
        return true;
      }
      still.resolve(t - still.since);
      return false;
    });
  }

  /**
   * Resolves once `frames` frames in a row drew every tile where the one before
   * did, with the milliseconds that took.
   */
  still(frames = 6): Promise<number> {
    return new Promise((resolve) => {
      this.#stills.push({ frames, resolve, since: this.#ticks.now() });
    });
  }

  /** Stops, and gives the trace as JSON lines. */
  stop(): { text: string; frames: number; lines: number; ms: number } {
    if (this.on) {
      this.#push({ k: "stop" });
    }
    this.#halt();
    for (const still of this.#stills) {
      still.resolve(-1);
    }
    this.#stills = [];
    const text = this.#lines.join("\n") + (this.#lines.length > 0 ? "\n" : "");
    const summary = {
      text,
      frames: this.#frame,
      lines: this.#lines.length,
      ms: round(this.#ticks.now() - this.#began),
    };
    this.#lines = [];
    return summary;
  }

  #halt() {
    this.#on = false;
    this.#stopFrames();
    this.#stopFrames = () => {};
  }

  #push(record: Readonly<Record<string, unknown>>, t = this.#ticks.now()) {
    this.#lines.push(JSON.stringify({ ...record, t: round(t), f: this.#frame }));
  }
}

/** The shell's one trace: every part of the layout reports to it. */
export const frameTrace = new FrameTrace();

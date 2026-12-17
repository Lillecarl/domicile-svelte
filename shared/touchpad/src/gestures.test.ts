import { describe, expect, test } from "bun:test";

import { type Act, accelerated, deadline, FEEL, IDLE, type Pad, type Touch, touched } from "./gestures";

/** The pad after every touch, and everything the pointer did. */
const run = (touches: Touch[], start: Pad = IDLE): { pad: Pad; acts: Act[] } =>
  touches.reduce(
    (sum, touch) => {
      const next = touched(sum.pad, touch);
      return { pad: next.pad, acts: [...sum.acts, ...next.acts] };
    },
    { pad: start, acts: [] as Act[] },
  );

const down = (id: number, x: number, y: number, t: number): Touch => ({ kind: "down", id, x, y, t });
const move = (id: number, x: number, y: number, t: number): Touch => ({ kind: "move", id, x, y, t });
const up = (id: number, x: number, y: number, t: number): Touch => ({ kind: "up", id, x, y, t });
const tick = (t: number): Touch => ({ kind: "tick", t });

const kinds = (acts: Act[]): string[] =>
  acts.map((act) => (act.kind === "press" || act.kind === "release" ? `${act.kind} ${act.button}` : act.kind));

describe("one finger", () => {
  test("a drag moves the pointer and clicks nothing", () => {
    const { pad, acts } = run([down(1, 0, 0, 0), move(1, 20, 0, 16), move(1, 40, 0, 32), up(1, 40, 0, 48)]);
    expect(kinds(acts)).toEqual(["move", "move"]);
    expect(pad).toEqual(IDLE);
  });

  test("a wobble inside the slop moves nothing", () => {
    expect(run([down(1, 0, 0, 0), move(1, 3, 2, 16), move(1, 5, 4, 32)]).acts).toEqual([]);
  });

  test("the slop is not added to the first motion", () => {
    const { acts } = run([down(1, 0, 0, 0), move(1, 6, 0, 100), move(1, 12, 0, 200)]);
    const [first] = acts;
    expect(first).toEqual({ kind: "move", ...accelerated(6, 0, 100, FEEL) });
  });

  test("a tap clicks once the drag gap passes", () => {
    const tapped = run([down(1, 10, 10, 0), up(1, 11, 10, 80)]);
    expect(tapped.acts).toEqual([]);
    expect(deadline(tapped.pad)).toBe(80 + FEEL.dragGapMs);
    expect(kinds(touched(tapped.pad, tick(80 + FEEL.dragGapMs - 1)).acts)).toEqual([]);
    const fired = touched(tapped.pad, tick(80 + FEEL.dragGapMs));
    expect(kinds(fired.acts)).toEqual(["press left", "release left"]);
    expect(fired.pad).toEqual(IDLE);
  });

  test("a long press is no tap", () => {
    const { pad, acts } = run([down(1, 10, 10, 0), up(1, 10, 10, FEEL.tapMs + 1)]);
    expect(acts).toEqual([]);
    expect(pad).toEqual(IDLE);
  });

  test("a touch after the gap clicks the tap at once and starts afresh", () => {
    const { acts, pad } = run([down(1, 0, 0, 0), up(1, 0, 0, 50), down(2, 0, 0, 50 + FEEL.dragGapMs + 1)]);
    expect(kinds(acts)).toEqual(["press left", "release left"]);
    expect(pad.kind).toBe("one");
  });
});

describe("tap then drag", () => {
  test("holds the left button while the finger moves, and lets go when it lifts", () => {
    const { acts, pad } = run([
      down(1, 0, 0, 0),
      up(1, 0, 0, 60),
      down(2, 0, 0, 150),
      move(2, 30, 0, 170),
      move(2, 60, 0, 190),
      up(2, 60, 0, 210),
    ]);
    expect(kinds(acts)).toEqual(["press left", "move", "move", "release left"]);
    expect(pad).toEqual(IDLE);
  });

  test("a second tap inside the gap is a double click", () => {
    const { acts } = run([down(1, 0, 0, 0), up(1, 0, 0, 60), down(2, 0, 0, 150), up(2, 0, 0, 200)]);
    expect(kinds(acts)).toEqual(["press left", "release left", "press left", "release left"]);
  });

  test("a cancelled drag lets go of the button", () => {
    const { acts, pad } = run([
      down(1, 0, 0, 0),
      up(1, 0, 0, 60),
      down(2, 0, 0, 150),
      move(2, 30, 0, 170),
      { kind: "cancel", id: 2, t: 180 },
    ]);
    expect(kinds(acts)).toEqual(["press left", "move", "release left"]);
    expect(pad).toEqual(IDLE);
  });

  test("a second finger during a drag lets go of the button and waits for both to lift", () => {
    const { acts, pad } = run([
      down(1, 0, 0, 0),
      up(1, 0, 0, 60),
      down(2, 0, 0, 150),
      move(2, 30, 0, 170),
      down(3, 50, 50, 180),
      move(2, 60, 0, 190),
      up(2, 60, 0, 200),
    ]);
    expect(kinds(acts)).toEqual(["press left", "move", "release left"]);
    expect(pad).toEqual({ kind: "lifting", ids: [3] });
  });
});

describe("two fingers", () => {
  test("tapped together, they right-click", () => {
    const { acts, pad } = run([down(1, 0, 0, 0), down(2, 40, 0, 20), up(1, 0, 0, 90), up(2, 40, 0, 100)]);
    expect(kinds(acts)).toEqual(["press right", "release right"]);
    expect(pad).toEqual(IDLE);
  });

  test("dragged together, they scroll the way the content goes", () => {
    const { acts } = run([
      down(1, 0, 100, 0),
      down(2, 40, 100, 10),
      move(1, 0, 80, 30),
      move(2, 40, 80, 30),
      move(1, 0, 60, 50),
      move(2, 40, 60, 50),
      up(1, 0, 60, 70),
      up(2, 40, 60, 70),
    ]);
    expect(kinds(acts)).toEqual(["scroll", "scroll", "scroll"]);
    const down_ = acts.reduce((sum, act) => sum + (act.kind === "scroll" ? act.dy : 0), 0);
    // Fingers up 40 px, both past the slop after the first pair: content scrolls down.
    expect(down_).toBeGreaterThan(0);
  });

  test("a second finger landing on a pending tap clicks it first", () => {
    const { acts } = run([down(1, 0, 0, 0), up(1, 0, 0, 50), down(2, 0, 0, 100), down(3, 30, 0, 110)]);
    expect(kinds(acts)).toEqual(["press left", "release left"]);
  });

  test("a third finger stops the gesture until every finger lifts", () => {
    const { acts, pad } = run([
      down(1, 0, 0, 0),
      down(2, 40, 0, 10),
      down(3, 80, 0, 20),
      up(1, 0, 0, 40),
      up(2, 40, 0, 40),
      down(4, 0, 0, 50),
      up(3, 80, 0, 60),
      up(4, 0, 0, 70),
    ]);
    expect(acts).toEqual([]);
    expect(pad).toEqual(IDLE);
  });
});

describe("acceleration", () => {
  test("a slow finger moves at the base speed", () => {
    expect(accelerated(1, 0, 1000, FEEL).dx).toBeCloseTo(FEEL.speed, 2);
  });

  test("a fast finger goes further, up to the cap", () => {
    const slow = accelerated(10, 0, 100, FEEL).dx;
    const fast = accelerated(10, 0, 5, FEEL).dx;
    expect(fast).toBeGreaterThan(slow);
    expect(accelerated(1000, 0, 1, FEEL).dx).toBe(1000 * FEEL.maxGain);
  });

  test("two events at the same instant do not divide by zero", () => {
    const { dx, dy } = accelerated(3, 4, 0, FEEL);
    expect(Number.isFinite(dx) && Number.isFinite(dy)).toBe(true);
  });
});

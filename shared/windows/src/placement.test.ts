import { describe, expect, test } from "bun:test";

import type { Box } from "./columns";
import { drawnBox, placementOf, type Places } from "./placement";

const box = (x: number): Box => ({ x, y: 0, width: 100, height: 50 });

const places = (over: Partial<Places> = {}): Places => ({
  parked: [],
  boxes: new Map([["tiled", box(1)]]),
  parkedBoxes: new Map([["parked", box(2)]]),
  isFloat: (key) => key === "float" || key === "parked",
  floatBox: (key) => (key === "float" || key === "parked" ? box(3) : undefined),
  ...over,
});

describe("placementOf", () => {
  test("a tiled window takes its strip box", () => {
    expect(placementOf("tiled", places())).toEqual({ box: box(1), fixed: false });
  });

  test("a float is fixed on its screen", () => {
    expect(placementOf("float", places())).toEqual({ box: box(3), fixed: true });
  });

  test("a parked float is in the parked row, not fixed", () => {
    expect(placementOf("parked", places({ parked: ["parked"] }))).toEqual({ box: box(2), fixed: false });
  });

  test("a parked window outside the overview has no box", () => {
    expect(placementOf("parked", places({ parked: ["parked"], parkedBoxes: new Map() })).box).toBeUndefined();
  });

  test("an unknown window has no box", () => {
    expect(placementOf("gone", places()).box).toBeUndefined();
  });
});

describe("drawnBox", () => {
  const offsets = { scroll: 10, by: { x: 1, y: 2 }, pull: 30 };

  test("a tile on the strip moves with its scroll and a swipe", () => {
    expect(drawnBox(box(100), false, offsets)).toEqual({ x: 91, y: 32, width: 100, height: 50 });
  });

  test("a fixed tile moves only with a drag", () => {
    expect(drawnBox(box(100), true, offsets)).toEqual({ x: 101, y: 2, width: 100, height: 50 });
  });
});

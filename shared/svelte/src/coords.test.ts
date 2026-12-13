import { describe, expect, test } from "bun:test";

import {
  type Point,
  atOffset,
  bottomLeftOf,
  type Rect,
  type Screen,
  between,
  clipped,
  contains,
  deskPoint,
  deskRect,
  deskRectAt,
  offsetIn,
  screenBounds,
  toDesk,
  toScreen,
} from "./coords";

const plain = (value: Point | Rect): Point | Rect => value;

// A main screen below the desk's top edge, as on a desk whose portrait
// monitor beside it is taller.
const main: Screen = { area: deskRect({ x: 0, y: 324, width: 2560, height: 1440 }) };
const side: Screen = { area: deskRect({ x: 2560, y: 0, width: 1241, height: 2207 }) };

describe("toScreen and toDesk", () => {
  test("a desk point lands from its screen's corner", () => {
    expect(plain(toScreen(main, deskPoint({ x: 10, y: 400 })))).toEqual({ x: 10, y: 76 });
    expect(plain(toScreen(side, deskPoint({ x: 2600, y: 5 })))).toEqual({ x: 40, y: 5 });
  });

  test("a frozen desk's frame covers the main screen from above it", () => {
    const frame = toScreen(main, deskRectAt([0, 0], [3801, 2207]));
    expect(plain(frame)).toEqual({ left: 0, top: -324, width: 3801, height: 2207 });
  });

  test("toDesk undoes toScreen", () => {
    const rect = deskRect({ x: 2700, y: 90, width: 30, height: 40 });
    expect(toDesk(side, toScreen(side, rect))).toEqual(rect);
    const point = deskPoint({ x: 1, y: 1000 });
    expect(toDesk(main, toScreen(main, point))).toEqual(point);
  });

  test("a screen's bounds start at its own corner", () => {
    expect(plain(screenBounds(side))).toEqual({ left: 0, top: 0, width: 1241, height: 2207 });
  });
});

describe("spaceless measures", () => {
  test("offsetIn is from the outer corner", () => {
    const outer = deskRect({ x: 100, y: 200, width: 50, height: 50 });
    expect(offsetIn(outer, deskPoint({ x: 110, y: 230 }))).toEqual({ x: 10, y: 30 });
  });

  test("atOffset undoes offsetIn", () => {
    const outer = deskRect({ x: 100, y: 200, width: 50, height: 50 });
    const at = deskPoint({ x: 110, y: 230 });
    expect(atOffset(outer, offsetIn(outer, at))).toEqual(at);
    expect(plain(bottomLeftOf(outer))).toEqual({ x: 100, y: 250 });
  });

  test("between is a move", () => {
    expect(between(deskPoint({ x: 5, y: 5 }), deskPoint({ x: 2, y: 9 }))).toEqual({ x: -3, y: 4 });
  });

  test("contains leaves out the far edges", () => {
    expect(contains(main.area, deskPoint({ x: 0, y: 324 }))).toBe(true);
    expect(contains(main.area, deskPoint({ x: 2560, y: 400 }))).toBe(false);
    expect(contains(main.area, deskPoint({ x: 10, y: 10 }))).toBe(false);
  });

  test("clipped keeps the part inside", () => {
    const tile = deskRect({ x: 2500, y: 400, width: 200, height: 100 });
    expect(plain(clipped(tile, main.area))).toEqual({ left: 2500, top: 400, width: 60, height: 100 });
    expect(clipped(tile, deskRect({ x: 0, y: 0, width: 10, height: 10 })).width).toBe(0);
  });
});

test("the spaces do not mix", () => {
  const desk = deskPoint({ x: 0, y: 0 });
  const screen = toScreen(main, desk);
  // @ts-expect-error a screen point is not a desk point
  toScreen(main, screen);
  // @ts-expect-error a plain point has no space
  toScreen(main, { x: 0, y: 0 });
  // @ts-expect-error a move needs both ends in one space
  between(desk, screen);
  // @ts-expect-error a desk rect does not contain a screen point
  contains(main.area, screen);
});

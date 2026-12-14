import { expect, test } from "bun:test";

import { fromPage, fromRoom, inRoom, lift, type Look, toPage } from "./lens";

const left: Look = { room: { x: 0, y: 0, width: 1000, height: 600 }, pan: 400, top: 100, zoom: 0.5 };
const right: Look = { room: { x: 1000, y: 200, width: 800, height: 400 }, pan: 900, top: 50, zoom: 0.5 };

test("the camera's pan is drawn at the middle of the room, the strip's top at `top`", () => {
  expect(inRoom(left, { x: 400, y: 0 })).toEqual({ x: 500, y: 100 });
  expect(toPage(right, { x: 900, y: 0, width: 200, height: 100 })).toEqual({ x: 1400, y: 250, width: 100, height: 50 });
});

test("from the page back to the strip is the inverse", () => {
  const box = { x: 123, y: 45, width: 300, height: 200 };
  for (const look of [left, right]) {
    expect(fromPage(look, toPage(look, box))).toEqual(box);
    expect(fromRoom(look, inRoom(look, box))).toEqual({ x: box.x, y: box.y });
  }
});

test("a tile lifted into the left screen's lens shows as the right screen looks", () => {
  const box = { x: 900, y: 10, width: 200, height: 100 };
  const by = lift(right, left);
  const drawn = toPage(left, { ...box, x: box.x + by.x, y: box.y + by.y });
  expect(drawn).toEqual(toPage(right, box));
  expect(lift(left, left)).toEqual({ x: 0, y: 0 });
});

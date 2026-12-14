import { expect, test } from "bun:test";

import { Floats } from "./floats.svelte";

const room = { x: 100, y: 40, width: 1000, height: 600 };
const floats = (opens = false) =>
  new Floats({
    opens: () => opens,
    wanted: () => ({ width: 400, height: 200 }),
    roomOf: () => room,
    placeOf: () => ({ room, y: 0 }),
  });

test("a window floats as it opened until chosen otherwise", () => {
  const afloat = floats(true);
  expect(afloat.isFloating("a")).toBe(true);
  afloat.choose("a", false, undefined);
  expect(afloat.isFloating("a")).toBe(false);
});

test("floated, it keeps its tile's size, in the middle of its room", () => {
  const afloat = floats();
  afloat.choose("a", true, { width: 500, height: 300 });
  expect(afloat.box("a")).toEqual({ x: 350, y: 190, width: 500, height: 300 });
});

test("a drag moves it, but some of it stays in the room", () => {
  const afloat = floats(true);
  afloat.moveBy("a", { x: 10, y: -5 });
  expect(afloat.box("a")).toMatchObject({ x: 410, y: 235 });
  afloat.moveBy("a", { x: 5000, y: 0 });
  expect(afloat.box("a").x).toBe(room.x + room.width - 48);
});

test("a resize keeps the top left corner", () => {
  const afloat = floats(true);
  const before = afloat.box("a");
  afloat.resize("a", { size: afloat.sizeOf("a"), moved: afloat.movedOf("a") }, { x: 100, y: 50 });
  expect(afloat.box("a")).toEqual({ x: before.x, y: before.y, width: 500, height: 250 });
});

test("a floating window keeps the size it first asked for", () => {
  let wanted: { width?: number; height?: number } | undefined;
  const afloat = new Floats({
    opens: () => true,
    wanted: () => wanted,
    roomOf: () => room,
    placeOf: () => ({ room, y: 0 }),
  });
  const fallback = afloat.sizeOf("a");
  wanted = { width: 400, height: 200 };
  expect(afloat.sizeOf("a")).toEqual({ width: 400, height: 200 });
  expect(fallback).not.toEqual({ width: 400, height: 200 });
  wanted = { width: 410, height: 230 };
  expect(afloat.sizeOf("a")).toEqual({ width: 400, height: 200 });
  afloat.keepOnly(new Set());
  expect(afloat.sizeOf("a")).toEqual({ width: 410, height: 230 });
});

test("a renamed window keeps its float", () => {
  const afloat = floats();
  afloat.choose("a", true, { width: 500, height: 300 });
  afloat.rename("a", "b");
  expect(afloat.isFloating("b")).toBe(true);
  expect(afloat.sizeOf("b")).toEqual({ width: 500, height: 300 });
  expect(afloat.isFloating("a")).toBe(false);
});

test("it forgets closed windows", () => {
  const afloat = floats();
  afloat.choose("a", true, { width: 500, height: 300 });
  afloat.keepOnly(new Set());
  expect(afloat.isFloating("a")).toBe(false);
});

import { expect, test } from "bun:test";

import { overlaps } from "./app-bounds.svelte";

const room = { x: 0, y: 32, width: 2560, height: 1408 };

test("a window inside its room overlaps it", () => {
  expect(overlaps({ x: 100, y: 40, width: 800, height: 600 }, room)).toBe(true);
});

test("a window part past the room's edge still overlaps it", () => {
  expect(overlaps({ x: 2400, y: 40, width: 800, height: 600 }, room)).toBe(true);
});

test("a window scrolled wholly past the edge does not", () => {
  expect(overlaps({ x: 2560, y: 40, width: 800, height: 600 }, room)).toBe(false);
});

test("a window on the workspace above does not", () => {
  expect(overlaps({ x: 100, y: -600, width: 800, height: 632 }, room)).toBe(false);
});

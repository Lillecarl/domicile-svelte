import { expect, test } from "bun:test";

import { roomInset } from "./settle.svelte";

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

// The left screen's room: the right screen starts at x 2560.
const room = rect(0, 32, 2560, 1408);

test("a tile settled inside its room is not cut", () => {
  expect(roomInset(room, rect(100, 40, 1000, 600), 0, 0, 1, 1)).toBe("inset(-8px -1460px -800px -100px)");
});

test("a tile sliding in from past the edge is cut at the edge where it is drawn", () => {
  // Settles at x 1500 from x 2300: 740 of its 1000 px are past the edge.
  const box = rect(1500, 40, 1000, 600);
  expect(roomInset(room, box, 800, 0, 1, 1)).toBe("inset(-8px 740px -800px -2300px)");
});

test("a scaled tile's cut is in its own pixels", () => {
  // Drawn at half size from x 2460: its 100 drawn px inside are 200 of its own.
  const box = rect(1000, 32, 1000, 600);
  expect(roomInset(room, box, 1460, 0, 0.5, 0.5)).toBe("inset(0px 800px -2216px -4920px)");
});

import { expect, test } from "bun:test";

import { moved, pinned, pinnedAs, type Pins, shownOf } from "./pinning";

const none: Pins = { order: [], unpinned: [] };
const self = (key: string) => key;

test("a key is pinned until unpinned", () => {
  expect(pinned(none, "a")).toBe(true);
  expect(pinned(pinnedAs(none, "a", false), "a")).toBe(false);
  expect(pinned(pinnedAs(pinnedAs(none, "a", false), "a", true), "a")).toBe(true);
});

test("unpinning twice keeps one entry", () => {
  expect(pinnedAs(pinnedAs(none, "a", false), "a", false).unpinned).toEqual(["a"]);
});

test("shown leaves out the unpinned and keeps the order", () => {
  const pins: Pins = { order: ["c", "a"], unpinned: ["b"] };
  expect(shownOf(pins, ["a", "b", "c", "d"], self)).toEqual(["c", "a", "d"]);
});

test("two moves in one drag both land", () => {
  const keys = ["a", "b", "c"];
  const once = moved(none, keys, "a", "b");
  expect(once.order).toEqual(["b", "a", "c"]);
  expect(moved(once, keys, "a", "c").order).toEqual(["b", "c", "a"]);
});

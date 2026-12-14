import { expect, test } from "bun:test";

import { hiddenAfter } from "./embed";

test("a sweep hides a view only if it was out of view as the sweep began", () => {
  expect(hiddenAfter("settled", "sweeping", false, false)).toBe(true);
  expect(hiddenAfter("settled", "sweeping", true, false)).toBe(false);
  expect(hiddenAfter("moving", "sweeping", false, false)).toBe(true);
});

test("a view made during a sweep, never seen, stays hidden", () => {
  expect(hiddenAfter("settled", "sweeping", undefined, false)).toBe(true);
});

test("coming into view mid-sweep does not show a hidden view", () => {
  expect(hiddenAfter("sweeping", "sweeping", true, true)).toBe(true);
  expect(hiddenAfter("sweeping", "sweeping", false, false)).toBe(false);
});

test("the sweep ending shows the view", () => {
  expect(hiddenAfter("sweeping", "settled", false, true)).toBe(false);
  expect(hiddenAfter("sweeping", "moving", false, true)).toBe(false);
});

test("plain motion never hides", () => {
  expect(hiddenAfter("settled", "moving", false, false)).toBe(false);
});

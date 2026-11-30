import { expect, test } from "bun:test";

import { followed, landing } from "./follow";

test("a gesture let go past half a step lands on it", () => {
  expect(landing(0.6, 0)).toBe(1);
  expect(landing(0.4, 0)).toBe(0);
  expect(landing(-0.7, 0)).toBe(-1);
});

test("a flick carries a short gesture the whole step", () => {
  expect(landing(0.2, 0.002)).toBe(1);
  expect(landing(0.6, -0.002)).toBe(0);
});

test("a step that is not there is never landed on, nor followed far", () => {
  expect(landing(0.9, 0, { back: true, ahead: false })).toBe(0);
  expect(followed(0.9, { back: true, ahead: false })).toBeCloseTo(0.15);
  expect(followed(-2, { back: true, ahead: true })).toBe(-1);
});

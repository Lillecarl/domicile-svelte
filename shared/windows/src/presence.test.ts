import { expect, test } from "bun:test";

import { isDrawnIn, motionIn, nextToWake, type PresenceFacts, presenceOf } from "./presence";

const facts = (over: Partial<PresenceFacts> = {}): PresenceFacts => ({
  captured: false,
  stilling: false,
  covered: false,
  inView: false,
  overview: false,
  active: false,
  asleep: false,
  letGo: false,
  discarded: false,
  ...over,
});

test("a page in view is shown, and one out of view occluded until let go", () => {
  expect(presenceOf(facts({ inView: true }))).toBe("shown");
  expect(presenceOf(facts())).toBe("occluded");
  expect(presenceOf(facts({ letGo: true }))).toBe("released");
  expect(presenceOf(facts({ discarded: true, letGo: true }))).toBe("unloaded");
});

test("a sleeping page sleeps in view and in the overview, under no view if let go", () => {
  expect(presenceOf(facts({ asleep: true, inView: true }))).toBe("asleep");
  expect(presenceOf(facts({ asleep: true, overview: true }))).toBe("asleep");
  expect(presenceOf(facts({ asleep: true, letGo: true, overview: true }))).toBe("released");
});

test("the active window never sleeps outside the overview: a hidden view takes no focus", () => {
  expect(presenceOf(facts({ asleep: true, inView: true, active: true }))).toBe("shown");
  expect(presenceOf(facts({ asleep: true, overview: true, active: true }))).toBe("asleep");
});

test("the overview shows every page that runs, and wakes none that does not", () => {
  expect(presenceOf(facts({ overview: true, letGo: true }))).toBe("shown");
  expect(presenceOf(facts({ overview: true, discarded: true }))).toBe("unloaded");
});

test("a captured page draws, covered or not; under a cover nothing else does", () => {
  expect(presenceOf(facts({ captured: true, asleep: true }))).toBe("shown");
  expect(presenceOf(facts({ covered: true, inView: true }))).toBe("released");
  expect(presenceOf(facts({ covered: true, captured: true }))).toBe("shown");
});

test("a page going under a cover draws until its still is taken, and is released after", () => {
  expect(presenceOf(facts({ covered: true, stilling: true }))).toBe("shown");
  expect(presenceOf(facts({ covered: true, stilling: false }))).toBe("released");
});

test("a view draws a shown, occluded or sleeping page, and hides only a sleeping one", () => {
  expect((["shown", "occluded", "asleep", "released", "unloaded"] as const).map(isDrawnIn)).toEqual([
    true,
    true,
    true,
    false,
    false,
  ]);
  expect(motionIn("asleep", true)).toBe("asleep");
  expect(motionIn("shown", true)).toBe("moving");
  expect(motionIn("occluded", false)).toBe("settled");
});

test("the active window wakes first, then the first to sleep", () => {
  expect(nextToWake(["a", "b", "c"], "b")).toBe("b");
  expect(nextToWake(["a", "b"], "z")).toBe("a");
  expect(nextToWake([], "a")).toBeUndefined();
});

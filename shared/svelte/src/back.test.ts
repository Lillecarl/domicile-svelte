import { expect, test } from "bun:test";

import { Back } from "./back";

test("Back closes the newest cover first, one per press", () => {
  const back = new Back();
  const closed: string[] = [];
  back.cover(() => closed.push("shade panel"));
  back.cover(() => closed.push("dialog"));
  expect(back.covers).toBe(2);
  expect(back.uncover()).toBe(true);
  expect(closed).toEqual(["dialog"]);
  expect(back.covers).toBe(1);
  expect(back.uncover()).toBe(true);
  expect(closed).toEqual(["dialog", "shade panel"]);
  expect(back.uncover()).toBe(false);
});

test("a cover that closes by itself no longer takes Back", () => {
  const back = new Back();
  const closed: string[] = [];
  back.cover(() => closed.push("first"));
  const gone = back.cover(() => closed.push("second"));
  gone();
  back.uncover();
  expect(closed).toEqual(["first"]);
});

test("the same close given twice is two covers", () => {
  const back = new Back();
  let closes = 0;
  const close = () => closes++;
  const first = back.cover(close);
  back.cover(close);
  first();
  expect(back.uncover()).toBe(true);
  expect(back.uncover()).toBe(false);
  expect(closes).toBe(1);
});

test("covers leave the window's own Back alone", () => {
  const back = new Back();
  back.take(() => true);
  expect(back.uncover()).toBe(false);
  expect(back.go()).toBe(true);
});

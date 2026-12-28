import { expect, test } from "bun:test";

import { marksOf, MOST_MARKS } from "./slider";

test("a slider with few steps marks each", () => {
  expect(marksOf(2, 3.5, 0.25)).toEqual([2, 2.25, 2.5, 2.75, 3, 3.25, 3.5]);
});

test("steps that do not add up exactly still land on round values", () => {
  expect(marksOf(0, 1, 0.1)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
});

test("a continuous slider marks nothing", () => {
  expect(marksOf(0, 1.5, 0.01)).toEqual([]);
  expect(marksOf(0, 100, 1)).toEqual([]);
  expect(marksOf(0, 10, "any")).toEqual([]);
});

test("the most steps marked is MOST_MARKS", () => {
  expect(marksOf(0, MOST_MARKS, 1)).toHaveLength(MOST_MARKS + 1);
  expect(marksOf(0, MOST_MARKS + 1, 1)).toEqual([]);
});

test("a range the step does not divide, or none at all, marks nothing", () => {
  expect(marksOf(0, 1, 0.3)).toEqual([]);
  expect(marksOf(1, 1, 0.25)).toEqual([]);
  expect(marksOf(0, 1, 0)).toEqual([]);
});

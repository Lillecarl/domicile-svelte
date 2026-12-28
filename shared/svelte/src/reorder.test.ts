import { describe, expect, test } from "bun:test";

import { arrange, moveTo, parseKeys } from "./reorder";

const self = (key: string) => key;

describe("arrange", () => {
  test("puts ordered keys first, in order, the rest after as they came", () => {
    expect(arrange(["a", "b", "c", "d"], self, ["c", "gone", "a"])).toEqual(["c", "a", "b", "d"]);
  });
});

describe("moveTo", () => {
  test("dragged right goes after the target, left before it", () => {
    expect(moveTo([], ["a", "b", "c"], "a", "b")).toEqual(["b", "a", "c"]);
    expect(moveTo([], ["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
  });

  test("keeps the places of keys not shown", () => {
    expect(moveTo(["gone", "a", "b"], ["a", "b", "c"], "c", "a")).toEqual(["gone", "c", "a", "b"]);
  });
});

describe("parseKeys", () => {
  test("reads a stored list, and nothing from anything else", () => {
    expect(parseKeys('["a","b"]')).toEqual(["a", "b"]);
    expect(parseKeys(null)).toEqual([]);
    expect(parseKeys("{")).toEqual([]);
    expect(parseKeys("[1]")).toEqual([]);
  });
});

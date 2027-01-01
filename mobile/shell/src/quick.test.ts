import { describe, expect, test } from "bun:test";

import { GRID, LOT, relocate, tileColumns } from "./quick";

const none = { order: [], hidden: [] };

test("large text takes a column from the tiles, for their captions", () => {
  expect([0.85, 1, 1.2, 1.25, 1.5].map(tileColumns)).toEqual([5, 5, 5, 4, 4]);
});

describe("relocate", () => {
  test("moves a tile among the shown ones", () => {
    expect(relocate(none, ["a", "b", "c"], [], "a", "c")).toEqual({ order: ["b", "c", "a"], hidden: [] });
  });

  test("parks a tile before the parked one it lands on, or last on the empty lot", () => {
    const layout = { order: [], hidden: ["x", "y"] };
    expect(relocate(layout, ["a", "b"], ["x", "y"], "a", "y")).toEqual({ order: [], hidden: ["x", "a", "y"] });
    expect(relocate(layout, ["a", "b"], ["x", "y"], "a", LOT)).toEqual({ order: [], hidden: ["x", "y", "a"] });
  });

  test("brings a parked tile back before a shown one, or last on the empty grid", () => {
    const layout = { order: ["b"], hidden: ["x"] };
    expect(relocate(layout, ["b", "a"], ["x"], "x", "a")).toEqual({ order: ["b", "x", "a"], hidden: [] });
    expect(relocate(layout, ["b", "a"], ["x"], "x", GRID)).toEqual({ order: ["b", "a", "x"], hidden: [] });
  });

  test("ignores the gaps of the place the tile is already in", () => {
    const layout = { order: ["a"], hidden: ["x"] };
    expect(relocate(layout, ["a"], ["x"], "a", GRID)).toBe(layout);
    expect(relocate(layout, ["a"], ["x"], "x", LOT)).toBe(layout);
  });
});

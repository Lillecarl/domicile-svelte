import { describe, expect, test } from "bun:test";

import { type Column, type Columns, carried, cellsOf, columnOfWidth, joined, withCells } from "./columns";

const HALF = 0.5;
// A column of cells; a cell of several windows is a stack, its first tab in front.
const cells = (...rows: string[][]): Column =>
  withCells(
    columnOfWidth([], HALF),
    rows.map((tabs) => ({ tabs, front: tabs[0] ?? "" })),
  );
const shape = (columns: Columns | "edge") =>
  columns === "edge" ? "edge" : columns.map((column) => cellsOf(column).map(({ tabs }) => tabs));

describe("carry", () => {
  test("a window alone in its column swaps places with the column beside", () => {
    const strip = [cells(["a"]), cells(["b"]), cells(["c"])];
    expect(shape(carried(strip, "b", "left", HALF))).toEqual([[["b"]], [["a"]], [["c"]]]);
    expect(shape(carried(strip, "b", "right", HALF))).toEqual([[["a"]], [["c"]], [["b"]]]);
  });

  test("a window that shares its column leaves it for a column of its own on that side", () => {
    const strip = [cells(["a"]), cells(["b"], ["c"])];
    expect(shape(carried(strip, "c", "left", HALF))).toEqual([[["a"]], [["c"]], [["b"]]]);
    expect(shape(carried(strip, "c", "right", HALF))).toEqual([[["a"]], [["b"]], [["c"]]]);
  });

  test("a tab leaves its stack for a column of its own on that side", () => {
    const strip = [cells(["a", "b"])];
    expect(shape(carried(strip, "b", "right", HALF))).toEqual([[["a"]], [["b"]]]);
    expect(shape(carried(strip, "b", "left", HALF))).toEqual([[["b"]], [["a"]]]);
  });

  test("a window swaps places with the cell above or below", () => {
    const strip = [cells(["a"], ["b"], ["c"])];
    expect(shape(carried(strip, "b", "up", HALF))).toEqual([[["b"], ["a"], ["c"]]]);
    expect(shape(carried(strip, "b", "down", HALF))).toEqual([[["a"], ["c"], ["b"]]]);
  });

  test("a tab leaves its stack for a cell of its own above or below it", () => {
    const strip = [cells(["a", "b"], ["c"])];
    expect(shape(carried(strip, "b", "down", HALF))).toEqual([[["a"], ["b"], ["c"]]]);
    expect(shape(carried(strip, "b", "up", HALF))).toEqual([[["b"], ["a"], ["c"]]]);
  });

  // The caller carries it on: to the screen beside, or the workspace above or below.
  test("at the end of the strip or the column it says so and changes nothing", () => {
    const strip = [cells(["a"], ["b"]), cells(["c"])];
    expect(carried(strip, "c", "right", HALF)).toBe("edge");
    expect(carried(strip, "a", "up", HALF)).toBe("edge");
    expect(carried(strip, "b", "down", HALF)).toBe("edge");
    expect(carried(strip, "z", "left", HALF)).toBe("edge");
  });
});

describe("join", () => {
  test("a window joins the column beside as its bottom cell", () => {
    const strip = [cells(["a"]), cells(["b"], ["c"])];
    expect(shape(joined(strip, "a", "right"))).toEqual([[["b"], ["c"], ["a"]]]);
    expect(shape(joined(strip, "c", "left"))).toEqual([[["a"], ["c"]], [["b"]]]);
  });

  test("a tab joins alone and leaves the rest of its stack", () => {
    const strip = [cells(["a", "b"]), cells(["c"])];
    expect(shape(joined(strip, "b", "right"))).toEqual([[["a"]], [["c"], ["b"]]]);
  });

  test("a window joins the cell above or below as a tab", () => {
    const strip = [cells(["a"], ["b"], ["c", "d"])];
    expect(shape(joined(strip, "b", "up"))).toEqual([
      [
        ["a", "b"],
        ["c", "d"],
      ],
    ]);
    expect(shape(joined(strip, "b", "down"))).toEqual([[["a"], ["c", "d", "b"]]]);
  });

  test("with nothing that way, nothing changes", () => {
    const strip = [cells(["a"], ["b"])];
    expect(joined(strip, "a", "left")).toBe(strip);
    expect(joined(strip, "a", "up")).toBe(strip);
    expect(joined(strip, "b", "down")).toBe(strip);
    expect(joined(strip, "z", "right")).toBe(strip);
  });
});

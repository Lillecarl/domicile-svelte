import { describe, expect, test } from "bun:test";

import {
  type Column,
  type Columns,
  cellsOf,
  center,
  columnOfWidth,
  consume,
  consumeOrExpel,
  edge,
  expel,
  filled,
  moveColumn,
  moveTab,
  moveWindow,
  neighbor,
  nextPreset,
  nthTab,
  place,
  pullIntoStack,
  scrollTo,
  setFull,
  shownNear,
  spans,
  stackedWith,
  stripHeight,
  tabRows,
  stackOrUnstack,
  stacksIn,
  successor,
  sync,
  tabBeside,
  toFront,
  toggleFull,
  unstack,
  withCells,
} from "./columns";

const HALF = 0.5;
// Columns of half width, from their windows.
const of = (...stacks: string[][]): Columns => stacks.map((windows) => ({ windows, width: HALF, full: false }));
const windowsOf = (columns: Columns) => columns.map((column) => column.windows);

describe("place", () => {
  test("puts columns side by side at their widths and splits a column's height", () => {
    const columns: Columns = [
      { windows: ["a"], width: 0.5, full: false },
      { windows: ["b", "c"], width: 0.25, full: false },
    ];
    const boxes = place(columns, { view: 410, gap: 10, height: 210 });
    expect(boxes.get("a")).toEqual({ x: 0, y: 0, width: 200, height: 210 });
    expect(boxes.get("b")).toEqual({ x: 210, y: 0, width: 100, height: 100 });
    expect(boxes.get("c")).toEqual({ x: 210, y: 110, width: 100, height: 100 });
  });

  test("a maximized column takes the view's whole width", () => {
    const columns = toggleFull(of(["a"], ["b"]), "a");
    expect(spans(columns, { view: 410, gap: 10 })).toEqual([
      { start: 0, end: 410 },
      { start: 420, end: 620 },
    ]);
  });
});

describe("sync", () => {
  test("opens a new window as a column right of the focused one", () => {
    expect(windowsOf(sync(of(["a"], ["b"]), ["a", "b", "c"], "a", HALF))).toEqual([["a"], ["c"], ["b"]]);
  });

  test("appends with nothing focused", () => {
    expect(windowsOf(sync(of(["a"]), ["a", "b"], undefined, HALF))).toEqual([["a"], ["b"]]);
  });

  test("drops closed windows and the columns they empty", () => {
    expect(windowsOf(sync(of(["a", "b"], ["c"]), ["a"], "a", HALF))).toEqual([["a"]]);
  });

  test("keeps a column's width", () => {
    expect(sync(toggleFull(of(["a"]), "a"), ["a"], "a", HALF)[0]?.full).toBe(true);
  });
});

describe("neighbor", () => {
  const columns = of(["a"], ["b", "c"], ["d"]);

  test("moves between columns and keeps the row where it can", () => {
    expect(neighbor(columns, "a", "right")).toBe("b");
    expect(neighbor(columns, "c", "right")).toBe("d");
    expect(neighbor(columns, "c", "left")).toBe("a");
  });

  test("moves within a column", () => {
    expect(neighbor(columns, "b", "down")).toBe("c");
    expect(neighbor(columns, "c", "up")).toBe("b");
  });

  test("stops at the edges", () => {
    expect(neighbor(columns, "a", "left")).toBeUndefined();
    expect(neighbor(columns, "b", "up")).toBeUndefined();
  });

  test("picks the first window when nothing is focused", () => {
    expect(neighbor(columns, undefined, "right")).toBe("a");
  });

  test("edge finds the first and last columns, keeping the row", () => {
    expect(edge(columns, "c", "first")).toBe("a");
    expect(edge(columns, "a", "last")).toBe("d");
  });
});

describe("successor", () => {
  test("the next window in the closed one's column takes its place", () => {
    expect(successor(of(["a", "b", "c"]), "b")).toBe("c");
  });

  test("the one above, when it was the column's last", () => {
    expect(successor(of(["a", "b"]), "b")).toBe("a");
  });

  test("the column to the right, when it was its column's only window", () => {
    expect(successor(of(["a"], ["b"], ["c"]), "b")).toBe("c");
  });

  test("the right column keeps the row where it can", () => {
    expect(successor(of(["a"], ["b"], ["c", "d"]), "b")).toBe("c");
  });

  test("the column to the left, when it was the last column", () => {
    expect(successor(of(["a"], ["b"]), "b")).toBe("a");
  });

  test("nothing, when it was the only window or is not on the strip", () => {
    expect(successor(of(["a"]), "a")).toBeUndefined();
    expect(successor(of(["a"]), "z")).toBeUndefined();
  });
});

describe("consume and expel", () => {
  test("a window sharing a column leaves for a column of its own on that side", () => {
    expect(windowsOf(consumeOrExpel(of(["a", "b"]), "b", "left", HALF))).toEqual([["b"], ["a"]]);
    expect(windowsOf(consumeOrExpel(of(["a", "b"]), "a", "right", HALF))).toEqual([["b"], ["a"]]);
  });

  test("a window alone joins the bottom of the column on that side", () => {
    expect(windowsOf(consumeOrExpel(of(["a", "b"], ["c"]), "c", "left", HALF))).toEqual([["a", "b", "c"]]);
    expect(windowsOf(consumeOrExpel(of(["a"], ["b"]), "a", "right", HALF))).toEqual([["b", "a"]]);
  });

  test("a window alone at the edge stays", () => {
    expect(windowsOf(consumeOrExpel(of(["a"], ["b"]), "a", "left", HALF))).toEqual([["a"], ["b"]]);
  });

  test("consume takes the next column's top window", () => {
    expect(windowsOf(consume(of(["a"], ["b", "c"]), "a"))).toEqual([["a", "b"], ["c"]]);
    expect(windowsOf(consume(of(["a"], ["b"]), "a"))).toEqual([["a", "b"]]);
  });

  test("expel moves a window right, and leaves a window alone be", () => {
    expect(windowsOf(expel(of(["a", "b"], ["c"]), "a", HALF))).toEqual([["b"], ["a"], ["c"]]);
    expect(windowsOf(expel(of(["a"], ["b"]), "a", HALF))).toEqual([["a"], ["b"]]);
  });
});

describe("moving", () => {
  test("moves a column one place, or to an end", () => {
    const columns = of(["a"], ["b"], ["c"]);
    expect(windowsOf(moveColumn(columns, "b", "left"))).toEqual([["b"], ["a"], ["c"]]);
    expect(windowsOf(moveColumn(columns, "b", "right"))).toEqual([["a"], ["c"], ["b"]]);
    expect(windowsOf(moveColumn(columns, "c", "first"))).toEqual([["c"], ["a"], ["b"]]);
    expect(windowsOf(moveColumn(columns, "a", "last"))).toEqual([["b"], ["c"], ["a"]]);
    expect(windowsOf(moveColumn(columns, "a", "left"))).toEqual([["a"], ["b"], ["c"]]);
  });

  test("moves a window within its column", () => {
    expect(windowsOf(moveWindow(of(["a", "b"]), "a", "down"))).toEqual([["b", "a"]]);
    expect(windowsOf(moveWindow(of(["a", "b"]), "a", "up"))).toEqual([["a", "b"]]);
  });
});

describe("widths", () => {
  const presets = [1 / 3, 1 / 2, 2 / 3];

  test("cycles through the presets, wider first, then around", () => {
    const half = of(["a"]);
    const twoThirds = nextPreset(half, "a", presets);
    expect(twoThirds[0]?.width).toBeCloseTo(2 / 3);
    expect(nextPreset(twoThirds, "a", presets)[0]?.width).toBeCloseTo(1 / 3);
  });

  test("a preset ends maximizing, and maximizing toggles back", () => {
    const full = toggleFull(of(["a"]), "a");
    expect(full[0]?.full).toBe(true);
    expect(toggleFull(full, "a")[0]).toEqual({ windows: ["a"], width: HALF, full: false });
    expect(nextPreset(full, "a", presets)[0]?.full).toBe(false);
  });
});

describe("scrolling", () => {
  const view = 1000;

  test("stays put while the span is in view", () => {
    expect(scrollTo(0, { start: 410, end: 810 }, view)).toBe(0);
  });

  test("scrolls right just far enough", () => {
    expect(scrollTo(0, { start: 820, end: 1220 }, view)).toBe(220);
  });

  test("scrolls left to the span's start", () => {
    expect(scrollTo(800, { start: 410, end: 810 }, view)).toBe(410);
  });

  test("centers a span", () => {
    expect(center({ start: 820, end: 1220 }, view)).toBe(520);
  });

  const strip = [
    { start: 0, end: 400 },
    { start: 410, end: 810 },
    { start: 820, end: 1220 },
  ];

  test("fills the view up to the strip's end", () => {
    // The last column closed: the view was at 520, past the strip's new end.
    expect(filled(520, strip.slice(0, 2), view)).toBe(0);
    expect(filled(520, strip, view)).toBe(220);
  });

  test("leaves a scroll that shows no empty view", () => {
    expect(filled(100, strip, view)).toBe(100);
  });

  test("starts a strip narrower than the view at its left", () => {
    expect(filled(300, strip.slice(0, 1), view)).toBe(0);
    expect(filled(-50, strip, view)).toBe(0);
    expect(filled(300, [], view)).toBe(0);
  });
});

describe("stacks", () => {
  // A column of cells; a cell of several windows is a stack, its first tab in front.
  const cells = (...rows: string[][]): Column =>
    withCells(
      columnOfWidth([], HALF),
      rows.map((tabs) => ({ tabs, front: tabs[0] ?? "" })),
    );
  const shape = (columns: Columns) => columns.map((column) => cellsOf(column).map(({ tabs }) => tabs));
  const fronts = (columns: Columns) => stacksIn(columns).map(({ front }) => front);

  test("a stack is one cell: its tabs share a box under the strip", () => {
    const strip = { row: 20, least: 50, gap: 2 };
    const boxes = place([cells(["a", "b"], ["c"])], { view: 410, gap: 10, height: 210, tabs: strip });
    expect(boxes.get("a")).toEqual({ x: 0, y: 20, width: 200, height: 80 });
    expect(boxes.get("b")).toEqual(boxes.get("a"));
    expect(boxes.get("c")).toEqual({ x: 0, y: 110, width: 200, height: 100 });
  });

  test("a strip takes another row when its tabs would be narrower than the least", () => {
    const strip = { row: 20, least: 50, gap: 2 };
    // Four fit 206 across: 4 * 50 + 3 * 2.
    expect(tabRows(4, 206, strip)).toBe(1);
    expect(tabRows(5, 206, strip)).toBe(2);
    expect(tabRows(3, 10, strip)).toBe(3);
    expect(stripHeight(5, 206, strip)).toBe(42);
    expect(stripHeight(1, 206, strip)).toBe(0);
    const boxes = place([cells(["a", "b", "c", "d", "e"])], { view: 422, gap: 10, height: 210, tabs: strip });
    expect(boxes.get("a")).toEqual({ x: 0, y: 42, width: 206, height: 168 });
  });

  test("moving up, down and across stops once at a stack, on its front tab", () => {
    const columns = [cells(["a"]), toFront([cells(["b", "c"], ["d"])], "c")[0] ?? cells()];
    expect(neighbor(columns, "a", "right")).toBe("c");
    expect(neighbor(columns, "d", "up")).toBe("c");
    expect(neighbor(columns, "b", "down")).toBe("d");
  });

  test("a window alone joins the stack on that side, and a tab leaves it", () => {
    const joined = stackOrUnstack([cells(["a"]), cells(["b"])], "b", "left", HALF);
    expect(shape(joined)).toEqual([[["a", "b"]]]);
    expect(fronts(joined)).toEqual(["b"]);
    const left = stackOrUnstack(joined, "a", "right", HALF);
    expect(shape(left)).toEqual([[["b"]], [["a"]]]);
  });

  test("stacking at the edge changes nothing", () => {
    const columns = [cells(["a"]), cells(["b"])];
    expect(stackOrUnstack(columns, "a", "left", HALF)).toBe(columns);
  });

  test("pulls the next column's top cell into the stack, and unstacks under it", () => {
    const pulled = pullIntoStack([cells(["a"]), cells(["b"], ["c"])], "a");
    expect(shape(pulled)).toEqual([[["a", "b"]], [["c"]]]);
    expect(fronts(pulled)).toEqual(["a"]);
    expect(shape(unstack(pulled, "a"))).toEqual([[["b"], ["a"]], [["c"]]]);
  });

  test("tabs step around the ends, move, and go by number", () => {
    const columns = [cells(["a", "b", "c"])];
    expect(tabBeside(columns, "a", "previous")).toBe("c");
    expect(tabBeside(columns, "c", "next")).toBe("a");
    expect(nthTab(columns, "a", 2)).toBe("b");
    expect(nthTab(columns, "a", 9)).toBe("c");
    expect(shape(moveTab(columns, "a", "next"))).toEqual([[["b", "a", "c"]]]);
    expect(moveTab(columns, "c", "next")).toBe(columns);
    expect(tabBeside([cells(["a"])], "a", "next")).toBeUndefined();
  });

  test("a closed front tab gives its place to the next tab", () => {
    const columns = toFront([cells(["a", "b", "c"])], "b");
    expect(successor(columns, "b")).toBe("c");
    expect(fronts(sync(columns, ["a", "c"], "b", HALF))).toEqual(["c"]);
    expect(shape(sync(columns, ["a"], "b", HALF))).toEqual([[["a"]]]);
  });

  test("a new window joins its opener's stack as the tab after it", () => {
    const opened = sync([cells(["a", "b"]), cells(["c"])], ["a", "b", "c", "d"], "a", HALF, (id) =>
      id === "d" ? "a" : undefined,
    );
    expect(shape(opened)).toEqual([[["a", "d", "b"]], [["c"]]]);
    expect(fronts(opened)).toEqual(["d"]);
  });

  test("column moves take the whole stack", () => {
    const columns = [cells(["a", "b"], ["c"]), cells(["d"])];
    expect(shape(consumeOrExpel(columns, "b", "right", HALF))).toEqual([[["c"]], [["a", "b"]], [["d"]]]);
    expect(shape(consume([cells(["d"]), cells(["a", "b"])], "d"))).toEqual([[["d"], ["a", "b"]]]);
    expect(shape(moveWindow(columns, "a", "down"))).toEqual([[["c"], ["a", "b"]], [["d"]]]);
  });

  test("filtering a column's windows leaves no stale stack", () => {
    const column = cells(["a", "b"]);
    expect(cellsOf({ ...column, windows: ["a"] })).toEqual([{ tabs: ["a"], front: "a" }]);
  });

  test("a stack joins another as its tab", () => {
    expect(shape(stackedWith([cells(["a"]), cells(["b"])], "a", "b"))).toEqual([[["b", "a"]]]);
  });
});

test("a window asks to be maximized, and not to be", () => {
  const before = of(["a"], ["b"]);
  const after = setFull(before, "b", true);
  expect(after.map(({ full }) => full)).toEqual([false, true]);
  expect(setFull(after, "b", true)).toEqual(after);
  expect(setFull(after, "b", false)).toEqual(before);
});

describe("shownNear", () => {
  const columns = [
    columnOfWidth(["a"], 0.5),
    { ...columnOfWidth(["b", "c", "d"], 0.5), stacks: [{ tabs: ["b", "c"], front: "c" }] },
    columnOfWidth(["e"], 0.5),
    columnOfWidth(["f"], 0.5),
  ];

  test("its column's other cells first, then the columns beside it, nearest first and left first", () => {
    expect(shownNear(columns, "b")).toEqual(["d", "a", "e", "f"]);
    expect(shownNear(columns, "f")).toEqual(["e", "c", "d", "a"]);
  });

  test("a window off the strip has none", () => {
    expect(shownNear(columns, "z")).toEqual([]);
  });
});

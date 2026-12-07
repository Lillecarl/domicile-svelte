import { describe, expect, test } from "bun:test";

import { columnOfWidth } from "./columns";
import {
  droppedIn,
  emptyWorkspace,
  movedTo,
  movedToNewFirst,
  nextId,
  placeAll,
  rowAt,
  rowsOf,
  synced,
  tidied,
  type Workspaces,
  workspaceOf,
} from "./workspaces";

const workspace = (id: number, ...columns: string[]) => ({
  ...emptyWorkspace(id, "main"),
  columns: columns.map((windows) => columnOfWidth(windows.split("+"), 0.5)),
});
const said = (workspaces: Workspaces) =>
  workspaces.map(({ id, columns, floating }) =>
    [id, ...columns.map(({ windows }) => windows.join("+")), ...floating.map((key) => `~${key}`)].join(" "),
  );
const three: Workspaces = [workspace(1, "a", "b+c"), workspace(2, "d"), emptyWorkspace(3, "main")];

describe("tidied", () => {
  test("drops the empty ones but the current and the last", () => {
    const all = [emptyWorkspace(1, "main"), workspace(2, "a"), emptyWorkspace(3, "main"), emptyWorkspace(4, "main")];
    expect(said(tidied(all, new Set([2]), ["main"]))).toEqual(["2 a", "4"]);
    expect(said(tidied(all, new Set([3]), ["main"]))).toEqual(["2 a", "3", "4"]);
    expect(said(tidied(all, new Set([4]), ["main"]))).toEqual(["2 a", "4"]);
  });

  test("adds an empty one when the last has a window", () => {
    expect(said(tidied([workspace(1, "a")], new Set([1]), ["main"]))).toEqual(["1 a", "2"]);
    expect(said(tidied([workspace(5, "a"), workspace(3, "b")], new Set([3]), ["main"]))).toEqual(["5 a", "3 b", "6"]);
    expect(said(tidied([emptyWorkspace(1, "main")], new Set([1]), ["main"]))).toEqual(["1"]);
  });

  test("keeps the ids, so the same ones stay the same", () => {
    expect(tidied(three, new Set([1]), ["main"])).toEqual(three);
  });

  test("each screen has its own, with an empty one at its end", () => {
    const side = { ...workspace(7, "s"), screen: "side" };
    const tidy = tidied([...three, side], new Set([1, 7]), ["main", "side"]);
    expect(tidy.map(({ id, screen }) => `${screen} ${id}`)).toEqual(["main 1", "main 2", "main 3", "side 7", "side 8"]);
  });

  test("a screen that went gives its workspaces to the first", () => {
    const side = { ...workspace(7, "s"), screen: "side" };
    const tidy = tidied([side, ...three], new Set([1]), ["main"]);
    expect(said(tidy)).toEqual(["7 s", "1 a b+c", "2 d", "3"]);
    expect(tidy.every(({ screen }) => screen === "main")).toBe(true);
  });
});

describe("synced", () => {
  test("drops what closed, and opens beside the focus", () => {
    const open = { tiled: ["a", "b", "d", "new"], floating: ["f"] };
    expect(said(synced(three, open, 1, "a", 0.5))).toEqual(["1 a new b ~f", "2 d", "3"]);
    expect(said(synced(three, open, 3, undefined, 0.5))).toEqual(["1 a b", "2 d", "3 new ~f"]);
  });

  test("opens a window on the workspace homeOf names, else at `at`", () => {
    const open = { tiled: ["a", "b", "c", "d", "mine", "theirs"], floating: [] };
    const home = (key: string) => (key === "mine" ? 3 : key === "theirs" ? 9 : undefined);
    expect(said(synced(three, open, 1, "a", 0.5, undefined, home))).toEqual(["1 a theirs b+c", "2 d", "3 mine"]);
  });

  test("leaves a placed window where it is, whatever homeOf says", () => {
    const open = { tiled: ["a", "b", "c", "d"], floating: [] };
    expect(said(synced(three, open, 1, "a", 0.5, undefined, () => 3))).toEqual(["1 a b+c", "2 d", "3"]);
  });

  test("leaves a floating window where it is", () => {
    const at2 = [workspace(1), { ...workspace(2), floating: ["f"] }];
    expect(said(synced(at2, { tiled: [], floating: ["f"] }, 1, undefined, 0.5))).toEqual(["1", "2 ~f"]);
  });
});

describe("movedToNewFirst", () => {
  test("puts a column, or a window, on a new workspace above the others", () => {
    expect(nextId(three)).toBe(4);
    expect(said(movedToNewFirst(three, "b", "column"))).toEqual(["4 b+c", "1 a", "2 d", "3"]);
    expect(said(movedToNewFirst(three, "b", "window"))).toEqual(["4 b", "1 a c", "2 d", "3"]);
  });

  test("takes a floating window", () => {
    const floating = [{ ...workspace(1, "a"), floating: ["f"] }, emptyWorkspace(2, "main")];
    expect(said(movedToNewFirst(floating, "f", "column"))).toEqual(["3 ~f", "1 a", "2"]);
  });

  test("puts the new one first on the window's own screen", () => {
    const side: Workspaces = [...three, { ...workspace(5, "x", "y"), screen: "side" }];
    const moved = movedToNewFirst(side, "y", "column");
    expect(moved.map(({ id, screen }) => `${screen} ${id}`)).toEqual([
      "main 1",
      "main 2",
      "main 3",
      "side 6",
      "side 5",
    ]);
  });

  test("changes nothing for what is all its workspace holds, or no window", () => {
    expect(movedToNewFirst(three, "d", "column")).toBe(three);
    expect(movedToNewFirst(three, "z", "column")).toBe(three);
  });
});

describe("movedTo", () => {
  test("takes a window, or its column, after the focus there", () => {
    expect(said(movedTo(three, "b", 2, "window", undefined))).toEqual(["1 a c", "2 d b", "3"]);
    expect(said(movedTo(three, "b", 2, "column", "d"))).toEqual(["1 a", "2 d b+c", "3"]);
    expect(said(movedTo(three, "d", 1, "column", "a"))).toEqual(["1 a d b+c", "2", "3"]);
  });

  test("changes nothing for the same workspace, or none", () => {
    expect(movedTo(three, "a", 1, "column", undefined)).toBe(three);
    expect(movedTo(three, "a", 9, "column", undefined)).toBe(three);
    expect(movedTo(three, "z", 1, "column", undefined)).toBe(three);
  });

  test("takes a floating window", () => {
    const floating = [{ ...workspace(1, "a"), floating: ["f"] }, emptyWorkspace(2, "main")];
    expect(said(movedTo(floating, "f", 2, "column", undefined))).toEqual(["1 a", "2 ~f"]);
  });
});

describe("droppedIn", () => {
  test("goes beside or into a column of another workspace", () => {
    expect(said(droppedIn(three, "a", { anchor: "d", side: "left" }, 0.5))).toEqual(["1 b+c", "2 a d", "3"]);
    expect(said(droppedIn(three, "c", { anchor: "d", side: "below" }, 0.5))).toEqual(["1 a b", "2 d+c", "3"]);
    expect(said(droppedIn(three, "c", { anchor: "a", side: "left" }, 0.5))).toEqual(["1 c a b", "2 d", "3"]);
    expect(said(droppedIn(three, "c", 3, 0.5))).toEqual(["1 a b", "2 d", "3 c"]);
  });
});

test("rows are down from the current one", () => {
  const rows = rowsOf(three, 2, { height: 800, gap: 8, empty: 100 });
  expect([...rows]).toEqual([
    [1, { y: -808, height: 800 }],
    [2, { y: 0, height: 800 }],
    [3, { y: 808, height: 100 }],
  ]);
  expect([-9999, -10, 0, 850].map((y) => rowAt(rows, y))).toEqual([1, 1, 2, 3]);
  const boxes = placeAll(
    three,
    () => ({ view: 1008, gap: 8, height: 800 }),
    rows,
    ({ id }) => ({ x: id === 1 ? 50 : 0, y: 0 }),
  );
  expect(boxes.get("c")).toMatchObject({ x: 558, y: -404 });
  expect(boxes.get("d")).toMatchObject({ x: 0, y: 0 });
});

test("finds a window's workspace", () => {
  expect(workspaceOf(three, "c")).toBe(1);
  expect(workspaceOf(three, "z")).toBeUndefined();
  expect(workspaceOf(three, undefined)).toBeUndefined();
});

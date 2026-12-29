import { expect, test } from "bun:test";

import { columnOfWidth } from "./columns";
import { type Page, parseSession, renamed, restored, savedOf, sessionOf, sleeperOf } from "./session";

const page = (url: string, more: Partial<Page> = {}): Page => ({
  url,
  title: url,
  profile: "personal",
  isApp: false,
  appId: "",
  isPrivate: false,
  partition: "",
  width: 0,
  height: 0,
  ...more,
});
const saved = (url: string, more: Partial<Page> = {}) => {
  const it = savedOf(page(url, more));
  if (it === undefined) {
    throw new Error(`${url} is not saved`);
  }
  return it;
};
const A = "https://a.example/";
const B = "https://b.example/";
const slack = { isApp: true, appId: "slack", profile: "work" };
// Two windows of one process.
const kitty = (key: string) => ({ key, desktopId: "kitty", title: key, pid: 10, pidfdInode: 99, argv: ["kitty"] });

test("private pages, popups and pages that open nothing again are not saved", () => {
  expect(savedOf(page(A))).toBeDefined();
  for (const more of [{ isPrivate: true }, { partition: "x" }, { popupWindow: 1 }, { width: 300 }]) {
    expect(savedOf(page(A, more))).toBeUndefined();
  }
  expect(savedOf(page(A, { profile: undefined }))).toBeUndefined();
  for (const url of ["", "about:blank", "blob:https://a.example/1", "domicile://shell/"]) {
    expect(savedOf(page(url))).toBeUndefined();
  }
});

const session = sessionOf(
  [
    { ...saved(A), key: "browser:1", id: "id-a" },
    { ...saved(B), key: "browser:2", id: "id-b" },
    { ...saved(B, slack), key: "browser:3", id: "id-slack" },
  ],
  [kitty("kitty"), kitty("kitty-2")],
  {
    workspaces: [
      [columnOfWidth(["kitty", "browser:2"], 0.5), columnOfWidth(["kitty-2"], 0.5)],
      [columnOfWidth(["browser:1"], 0.3), columnOfWidth(["unsaved"], 0.3)],
      [],
    ],
    at: 1,
    screens: ["DP-1", "DP-1", "HDMI-1"],
    shown: [2],
  },
  ["browser:3"],
);

test("a session has its windows' columns", () => {
  expect(session.workspaces.map((columns) => columns.map(({ windows }) => windows))).toEqual([
    [["kitty", 1], ["kitty-2"]],
    [[0]],
    [],
  ]);
  expect(session.parked).toEqual([2]);
  expect(parseSession(JSON.stringify(session))).toEqual(session);
});

test("text that is no session is none", () => {
  const broken = [
    { parked: [9] },
    { screens: [1] },
    { shown: ["x"] },
    { pages: session.pages.map((each) => ({ ...each, id: 1 })) },
  ].map((more) => JSON.stringify({ ...session, ...more }));
  for (const text of [null, "", "{", "[]", "{}", ...broken]) {
    expect(parseSession(text)).toBeUndefined();
  }
});

test("a session saved without workspaces or native windows has one workspace and none", () => {
  const { pages, parked, workspaces } = session;
  expect(parseSession(JSON.stringify({ pages, parked, columns: workspaces[1] }))).toEqual({
    pages,
    parked,
    workspaces: [workspaces[1] ?? []],
    at: 0,
    screens: [],
    shown: [],
    native: [],
  });
});

test("on an empty desk every page sleeps in its place, and native windows start again", () => {
  const { asleep, workspaces, at, parked, starting, commands } = restored(session, []);
  expect(asleep.map(({ key, url }) => [key, url])).toEqual([
    ["asleep:0", A],
    ["asleep:1", B],
    ["asleep:2", B],
  ]);
  expect(workspaces).toEqual([
    [columnOfWidth(["starting:0", "asleep:1"], 0.5), columnOfWidth(["starting:1"], 0.5)],
    [columnOfWidth(["asleep:0"], 0.3)],
    [],
  ]);
  expect(at).toBe(1);
  expect(parked).toEqual(["asleep:2"]);
  expect(restored(session, [])).toMatchObject({ screens: ["DP-1", "DP-1", "HDMI-1"], shown: [2] });
  expect(starting.map(({ key }) => key)).toEqual(["starting:0", "starting:1"]);
  expect(commands).toEqual([["kitty"]]);
});

test("after a shell reload open windows keep their keys and places", () => {
  const { asleep, workspaces, parked } = restored(
    session,
    [
      { key: "browser:7", page: saved(A) },
      // An app is the same one wherever it has gone.
      { key: "browser:8", page: saved("https://b.example/elsewhere", slack) },
    ],
    [{ key: "kitty-2", pid: 10, pidfdInode: 99 }],
  );
  expect(asleep.map(({ key }) => key)).toEqual(["asleep:1"]);
  expect(workspaces.map((columns) => columns.map(({ windows }) => windows))).toEqual([
    [["asleep:1"], ["kitty-2"]],
    [["browser:7"]],
    [],
  ]);
  expect(parked).toEqual(["browser:8"]);
});

test("a page keeps its id across a restart and a shell reload, and one saved before ids were gets one", () => {
  expect(restored(session, []).asleep.map(({ id }) => id)).toEqual(["id-a", "id-b", "id-slack"]);
  const { ids, asleep } = restored(session, [{ key: "browser:7", page: saved(A) }]);
  expect(ids.get("browser:7")).toBe("id-a");
  expect(asleep.map(({ key, id }) => ids.get(key) === id)).toEqual([true, true]);
  const old = parseSession(JSON.stringify({ ...session, pages: [saved(A), saved(B), saved(B, slack)] }));
  if (old === undefined) {
    throw new Error("a session saved before ids is a session");
  }
  let made = 0;
  expect(restored(old, [], [], () => `new-${made++}`).asleep.map(({ id }) => id)).toEqual(["new-0", "new-1", "new-2"]);
});

test("two windows of one address take one page each", () => {
  const twice = sessionOf(
    [
      { ...saved(A), key: "1", id: "1" },
      { ...saved(A), key: "2", id: "2" },
    ],
    [],
    { workspaces: [], at: 0, screens: [], shown: [] },
    [],
  );
  const { asleep } = restored(twice, [{ key: "browser:1", page: saved(A) }]);
  expect(asleep.map(({ key }) => key)).toEqual(["asleep:1"]);
});

test("a page in another profile is another page", () => {
  expect(sleeperOf([saved(A)], saved(A, { profile: "work" }))).toBeUndefined();
  expect(sleeperOf([saved(A)], saved(B))).toBeUndefined();
  expect(sleeperOf([saved(A)], saved(A))).toBeDefined();
});

test("a stack is saved, restored, and keeps a woken page in it", () => {
  const stack = { tabs: ["kitty", "browser:1"], front: "browser:1" };
  const stacked = sessionOf(
    [{ ...saved(A), key: "browser:1", id: "id-a" }],
    [kitty("kitty")],
    {
      workspaces: [[{ ...columnOfWidth(["kitty", "browser:1"], 0.5), stacks: [stack] }]],
      at: 0,
      screens: ["DP-1"],
      shown: [],
    },
    [],
  );
  expect(stacked.workspaces[0]?.[0]?.stacks).toEqual([{ tabs: ["kitty", 0], front: 0 }]);
  expect(parseSession(JSON.stringify(stacked))).toEqual(stacked);
  const [column] = restored(stacked, [], [{ key: "kitty", pid: 10, pidfdInode: 99 }]).workspaces[0] ?? [];
  expect(column?.stacks).toEqual([{ tabs: ["kitty", "asleep:0"], front: "asleep:0" }]);
  const woken = renamed(column === undefined ? [] : [column], "asleep:0", "browser:5");
  expect(woken[0]?.stacks).toEqual([{ tabs: ["kitty", "browser:5"], front: "browser:5" }]);
});

test("a stack whose front is not saved keeps its other tabs as tabs", () => {
  const stack = { tabs: ["browser:1", "browser:2", "browser:3"], front: "browser:2" };
  const stacked = sessionOf(
    [
      { ...saved(A), key: "browser:1", id: "id-a" },
      { ...saved(B), key: "browser:3", id: "id-b" },
    ],
    [],
    {
      workspaces: [[{ ...columnOfWidth(stack.tabs, 0.5), stacks: [stack] }]],
      at: 0,
      screens: ["DP-1"],
      shown: [],
    },
    [],
  );
  expect(stacked.workspaces[0]?.[0]?.stacks).toEqual([{ tabs: [0, 1], front: 0 }]);
  const [column] = restored(stacked, []).workspaces[0] ?? [];
  expect(column?.stacks).toEqual([{ tabs: ["asleep:0", "asleep:1"], front: "asleep:0" }]);
});

test("a woken page takes its sleeper's place", () => {
  const columns = [columnOfWidth(["x", "asleep:0"], 0.5), columnOfWidth(["browser:1"], 0.3)];
  expect(renamed(columns, "asleep:0", "browser:1")).toEqual([columnOfWidth(["x", "browser:1"], 0.5)]);
  expect(renamed(columns, "gone", "browser:1")).toEqual(columns);
});

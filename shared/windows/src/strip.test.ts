import { describe, expect, test } from "bun:test";

import { paid } from "@domicile-svelte/svelte";

import * as S from "./strip";
import { problemsOf } from "./strip-invariants";

const screen = (name: string, x = 0): S.Screen => ({ name, room: { x, y: 0, width: 1000, height: 600 } });

const envOf = (tiled: readonly string[], screens = [screen("main")], floating: readonly string[] = []): S.Env => ({
  screens,
  open: { tiled, floating },
  width: 1 / 2,
  presets: [1 / 3, 1 / 2, 2 / 3],
  gap: 0,
  tabWidth: 120,
});

/** What the input side does: the desktop's open windows and its focus report, then a step. */
const step = (strip: S.Strip, env: S.Env, focused?: string) => whole(S.stepped(strip, env, focused), env);

/** `strip`, failing the test when it breaks an invariant. */
const whole = (strip: S.Strip, env: S.Env): S.Strip => {
  expect(problemsOf(strip, env)).toEqual([]);
  return strip;
};

/** Opens `keys` one by one, each reported focused as it opens, as a native window is. */
const opened = (keys: readonly string[], screens?: S.Screen[]) => {
  let strip = S.normalized(S.initial(envOf([], screens)), envOf([], screens));
  keys.forEach((key, at) => {
    strip = step(strip, envOf(keys.slice(0, at + 1), screens), key);
  });
  return { strip, env: envOf(keys, screens) };
};

const act = <A extends unknown[]>(
  strip: S.Strip,
  env: S.Env,
  action: (strip: S.Strip, env: S.Env, ...args: A) => S.Strip,
  ...args: A
) => whole(S.acted(strip, env, action, ...args), env);

const strips = (strip: S.Strip) =>
  strip.workspaces.map(({ id, columns }) => ({ id, windows: columns.map(({ windows }) => windows.join("+")) }));

describe("restored", () => {
  test("each workspace goes back to its screen, which shows what it showed", () => {
    const screens = [screen("main"), screen("side", 1000)];
    const { strip, env } = opened(["a", "b", "c"], screens);
    const column = (key: string) => ({ windows: [key], width: 1 / 2, full: false });
    const all = [
      { id: 1, screen: "main", columns: [column("a")], floating: [] },
      { id: 2, screen: "side", columns: [column("b")], floating: [] },
      { id: 3, screen: "side", columns: [column("c")], floating: [] },
    ];
    const next = act(strip, env, S.restored, all, 1, [], [3]);
    expect(next.workspaces.filter(({ columns }) => columns.length > 0).map(({ id, screen }) => [id, screen])).toEqual([
      [1, "main"],
      [2, "side"],
      [3, "side"],
    ]);
    expect([...next.shownOn]).toEqual([
      ["main", 1],
      ["side", 3],
    ]);
  });

  test("a tab stack comes back as tabs", () => {
    // `k` opens last, so it holds the keyboard and no tab is the front for having it.
    const keys = ["a", "b", "c", "k"];
    let { strip, env } = opened(keys);
    const stack = { tabs: ["a", "b", "c"], front: "b" };
    const all = [
      { id: 1, screen: "main", columns: [{ windows: ["k"], width: 1 / 2, full: true }], floating: [] },
      {
        id: 2,
        screen: "main",
        columns: [{ windows: ["a", "b", "c"], width: 1 / 2, full: true, stacks: [stack] }],
        floating: [],
      },
    ];
    strip = act(strip, env, S.restored, all, 1, [], []);
    strip = step(strip, env, "k");
    expect(strip.workspaces[1]?.columns[0]?.stacks).toEqual([stack]);
  });
});

describe("rename", () => {
  test("every record of a window follows its new key", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.focus, "a");
    strip = act(strip, env, S.toggleFullscreen);
    strip = { ...strip, quiet: ["a"], asked: ["a"], parkedSizes: new Map([["a", { width: 1, height: 2 }]]) };
    const next = envOf(["c", "b"]);
    strip = whole(S.normalized(S.renamed(strip, next, "a", "c"), next), next);
    expect(strips(strip)[0]?.windows).toEqual(["c", "b"]);
    expect({
      active: strip.active,
      fullscreen: strip.fullscreen,
      quiet: strip.quiet,
      asked: strip.asked,
      sizes: [...strip.parkedSizes.keys()],
    }).toEqual({ active: "c", fullscreen: ["c"], quiet: ["c"], asked: ["c"], sizes: ["c"] });
  });

  test("a new key placed already keeps one place, the old key's", () => {
    let { strip } = opened(["a", "b", "c"]);
    const next = envOf(["c", "b"]);
    strip = whole(S.normalized(S.renamed(strip, next, "a", "c"), next), next);
    expect(strips(strip)[0]?.windows).toEqual(["c", "b"]);
  });
});

describe("open and close", () => {
  test("a new window gets a column right of the active one", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.focus, "a");
    strip = step(strip, envOf(["a", "b", "c"]), "c");
    expect(strips(strip)[0]?.windows).toEqual(["a", "c", "b"]);
    expect(strip.active).toBe("c");
  });

  test("the active window closed: the keyboard goes to its successor", () => {
    let { strip } = opened(["a", "b", "c"]);
    strip = S.normalized(S.focus(strip, envOf(["a", "b", "c"]), "b"), envOf(["a", "b", "c"]));
    strip = step(strip, envOf(["a", "c"]));
    expect({ active: strip.active, windows: strips(strip)[0]?.windows }).toEqual({ active: "c", windows: ["a", "c"] });
  });

  test("the same focus report twice does not take the keyboard back", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.focus, "a");
    strip = step(strip, env, "b");
    expect(strip.active).toBe("a");
  });

  test("a late report for a closed window leaves the keyboard where it went (#80)", () => {
    let { strip } = opened(["a", "b", "c"]);
    strip = step(strip, envOf(["a", "c"]));
    strip = step(strip, envOf(["a", "c"]), "b");
    expect(strip.active).toBe("c");
  });

  test("a report that comes before its window is listed waits for it (#79)", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.focus, "a");
    strip = step(strip, env, "c");
    expect(strip.active).toBe("a");
    strip = step(strip, envOf(["a", "b", "c"]), "c");
    expect({ active: strip.active, windows: strips(strip)[0]?.windows }).toEqual({
      active: "c",
      windows: ["a", "c", "b"],
    });
  });

  test("fast moves across native windows step one column each; their echoes pull nothing back (#81)", () => {
    const { strip: first } = opened(["a", "b", "c", "d"]);
    const env = { ...envOf(["a", "b", "c", "d"]), echoes: () => true };
    let strip = act(first, env, S.move, "left");
    strip = act(strip, env, S.move, "left");
    strip = act(strip, env, S.move, "left");
    expect(strip.active).toBe("a");
    for (const echo of ["c", "b", "a"]) {
      strip = step(strip, env, echo);
      expect(strip.active).toBe("a");
    }
  });

  test("every screen keeps one empty workspace at its end", () => {
    const { strip } = opened(["a"]);
    expect(strips(strip)).toEqual([
      { id: 1, windows: ["a"] },
      { id: 2, windows: [] },
    ]);
  });
});

describe("focus", () => {
  test("move steps through the columns and stops at the strip's end", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = act(strip, env, S.move, "left");
    strip = act(strip, env, S.move, "left");
    const left = strip.active;
    strip = act(strip, env, S.move, "left");
    expect({ left, after: strip.active }).toEqual({ left: "a", after: "a" });
  });

  test("moveToEdge focuses the last column", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = act(strip, env, S.focus, "a");
    strip = act(strip, env, S.moveToEdge, "last");
    expect(strip.active).toBe("c");
  });

  test("history: a workspace shown again gives the keyboard to its window that had it last", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.focus, "a");
    strip = act(strip, env, S.moveToWorkspace, "down");
    strip = act(strip, env, S.focusWorkspace, "up");
    expect(strip.active).toBe("b");
    strip = act(strip, env, S.focusWorkspace, "down");
    expect(strip.active).toBe("a");
  });
});

describe("columns", () => {
  test("consume and expel", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = act(strip, env, S.focus, "b");
    strip = act(strip, env, S.consume);
    const consumed = strips(strip)[0]?.windows;
    strip = act(strip, env, S.focus, "c");
    strip = act(strip, env, S.expel);
    expect({ consumed, expelled: strips(strip)[0]?.windows }).toEqual({
      consumed: ["a", "b+c"],
      expelled: ["a", "b", "c"],
    });
  });

  test("consumeOrExpel left puts the active window in the column on its left", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.consumeOrExpel, "left");
    expect(strips(strip)[0]?.windows).toEqual(["a+b"]);
  });

  test("moveColumn to first", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = act(strip, env, S.moveColumn, "first");
    expect(strips(strip)[0]?.windows).toEqual(["c", "a", "b"]);
  });

  test("the active window comes to the front of its stack", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.stackOrUnstack, "left");
    const stack = strip.workspaces[0]?.columns[0]?.stacks?.[0];
    strip = act(strip, env, S.focusTab, "previous");
    const after = strip.workspaces[0]?.columns[0]?.stacks?.[0];
    expect({ before: stack?.front, active: strip.active, after: after?.front }).toEqual({
      before: "b",
      active: "a",
      after: "a",
    });
  });
});

describe("park and show", () => {
  test("park takes the window off the strip and focuses its neighbor", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = act(strip, env, S.focus, "b");
    strip = act(strip, env, S.park);
    expect({ parked: strip.parked, active: strip.active, windows: strips(strip)[0]?.windows }).toEqual({
      parked: ["b"],
      active: "a",
      windows: ["a", "c"],
    });
  });

  test("show puts it back right of the active window and focuses it", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = act(strip, env, S.park);
    strip = act(strip, env, S.focus, "a");
    strip = act(strip, env, S.show, "c");
    expect({ parked: strip.parked, active: strip.active, windows: strips(strip)[0]?.windows }).toEqual({
      parked: [],
      active: "c",
      windows: ["a", "c", "b"],
    });
  });

  test("a parked window that takes the keyboard by itself comes back", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.park);
    strip = step(strip, env, "a");
    strip = step(strip, env, "b");
    expect({ parked: strip.parked, active: strip.active }).toEqual({ parked: [], active: "b" });
  });
});

describe("workspaces", () => {
  test("moveToWorkspace down shows the workspace below with the column on it", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.moveToWorkspace, "down");
    expect({ strips: strips(strip), shown: S.shownOf(strip, env), active: strip.active }).toEqual({
      strips: [
        { id: 1, windows: ["a"] },
        { id: 2, windows: ["b"] },
        { id: 3, windows: [] },
      ],
      shown: 2,
      active: "b",
    });
  });

  test("moveToWorkspace up from the first makes a new first workspace", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.moveToWorkspace, "up");
    expect({ strips: strips(strip), shown: S.shownOf(strip, env) }).toEqual({
      strips: [
        { id: 3, windows: ["b"] },
        { id: 1, windows: ["a"] },
        { id: 2, windows: [] },
      ],
      shown: 3,
    });
  });

  test("recentFirst puts the windows that held the keyboard last first", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = act(strip, env, S.focus, "a");
    const listed = ["a", "b", "c", "d"].map((key) => ({ key }));
    expect(S.recentFirst(listed, strip).map(({ key }) => key)).toEqual(["a", "c", "b", "d"]);
  });

  test("go down onto the empty last workspace, then up again", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.moveToWorkspace, "down");
    strip = act(strip, env, S.go, "down");
    expect({ shown: S.shownOf(strip, env), active: strip.active }).toEqual({ shown: 3, active: undefined });
    strip = act(strip, env, S.go, "up");
    expect({ shown: S.shownOf(strip, env), active: strip.active }).toEqual({ shown: 2, active: "b" });
  });

  test("an emptied workspace that is not shown goes away", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.moveToWorkspace, "down");
    strip = act(strip, env, S.focusWorkspace, "up");
    strip = act(strip, env, S.moveToWorkspace, "down");
    expect(strips(strip)).toEqual([
      { id: 2, windows: ["b", "a"] },
      { id: 3, windows: [] },
    ]);
  });

  test("previous goes back to the workspace shown before", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.moveToWorkspace, "down");
    strip = act(strip, env, S.focusWorkspace, "previous");
    expect({ shown: S.shownOf(strip, env), active: strip.active }).toEqual({ shown: 1, active: "a" });
  });

  test("the shown workspace follows the active window", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.moveToWorkspace, "down");
    strip = act(strip, env, S.focus, "a");
    expect(S.shownOf(strip, env)).toBe(1);
  });
});

describe("screens", () => {
  const two = [screen("left", 0), screen("right", 1000)];

  test("move past the strip's end goes to the screen beside", () => {
    let { strip, env } = opened(["a"], two);
    strip = act(strip, env, S.move, "right");
    expect(S.hereOf(strip, env)).toBe("right");
    expect(strip.active).toBeUndefined();
  });

  test("moveToScreen takes the column to the workspace the other screen shows", () => {
    let { strip, env } = opened(["a", "b"], two);
    strip = act(strip, env, S.moveToScreen, "right");
    const right = strip.workspaces.filter((each) => each.screen === "right");
    expect({
      right: right.map(({ columns }) => columns.map(({ windows }) => windows.join("+"))),
      here: S.hereOf(strip, env),
      active: strip.active,
    }).toEqual({ right: [["b"], []], here: "right", active: "b" });
  });

  test("a screen that goes away hands its workspaces to the first", () => {
    let { strip, env } = opened(["a", "b"], two);
    strip = act(strip, env, S.moveToScreen, "right");
    const one = envOf(["a", "b"], [screen("left")]);
    strip = S.normalized(strip, one);
    expect(strip.workspaces.every((each) => each.screen === "left")).toBe(true);
    expect(strip.workspaces.flatMap(({ columns }) => columns.flatMap(({ windows }) => windows)).sort()).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("scroll", () => {
  test("the active column scrolls into view, and back", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    const atC = strip.scrolls.get(1);
    strip = act(strip, env, S.moveToEdge, "first");
    expect({ atC, atA: strip.scrolls.get(1) }).toEqual({ atC: 500, atA: 0 });
  });

  test("a closed column leaves no empty view at the end", () => {
    let { strip } = opened(["a", "b", "c"]);
    strip = step(strip, envOf(["a", "b"]));
    expect(strip.scrolls.get(1)).toBe(0);
  });

  test("center puts the active column in the middle, within the strip", () => {
    let { strip, env } = opened(["a", "b", "c", "d"]);
    strip = act(strip, env, S.focus, "b");
    strip = act(strip, env, S.center);
    expect(strip.scrolls.get(1)).toBe(250);
  });

  test("the overview leaves the scroll alone", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = act(strip, env, S.toggleOverview);
    strip = act(strip, env, S.focus, "a");
    expect(strip.scrolls.get(1)).toBe(500);
  });
});

const pageOf = (key: string, url = `https://${key}.example/`): S.PageFacts => ({
  key,
  url,
  profile: undefined,
  kept: true,
});

/** Pages `keys` listed as the desktop lists them, all tiled; no focus report, as for pages. */
const pagesEnv = (
  keys: readonly string[],
  urls: Record<string, string> = {},
  origins = new Map<string, S.Origin>(),
) => ({
  ...envOf(keys),
  pages: keys.map((key) => pageOf(key, urls[key])),
  origins,
});

describe("pages and what the desktop is owed", () => {
  test("pages open at the first listing take no keyboard; a new one does, beside the active", () => {
    let strip = S.stepped(S.initial(pagesEnv([])), pagesEnv(["a", "b"]), undefined);
    expect({ active: strip.active, owed: strip.owed }).toEqual({ active: undefined, owed: [] });
    strip = act(strip, pagesEnv(["a", "b"]), S.focus, "a");
    strip = paid(strip, strip.owed.length);
    strip = S.stepped(strip, pagesEnv(["a", "b", "c"]), undefined);
    expect({ windows: strips(strip)[0]?.windows, active: strip.active, owed: strip.owed }).toEqual({
      windows: ["a", "c", "b"],
      active: "c",
      owed: [{ kind: "focus", key: "c", warp: false }],
    });
    expect({ c: S.isNew(strip, "c"), a: S.isNew(strip, "a") }).toEqual({ c: true, a: false });
  });

  test("a page the shell opened again, or an agent opened, takes no keyboard", () => {
    let strip = S.stepped(S.initial(pagesEnv([])), pagesEnv(["a"]), undefined);
    strip = act(strip, pagesEnv(["a"]), S.focus, "a");
    strip = act(strip, pagesEnv(["a"]), S.quieted, "q");
    strip = paid(strip, strip.owed.length);
    strip = S.stepped(strip, pagesEnv(["a", "q", "g"], {}, new Map([["g", { agent: "seat" }]])), undefined);
    expect({ active: strip.active, owed: strip.owed, quiet: strip.quiet }).toEqual({
      active: "a",
      owed: [],
      quiet: [],
    });
  });

  test("a new tab joins the stack it was asked for, and an ask lapses", () => {
    let strip = S.stepped(S.initial(pagesEnv([])), pagesEnv(["a", "b"]), undefined);
    strip = act(strip, pagesEnv(["a", "b"]), S.focus, "a");
    strip = act(strip, pagesEnv(["a", "b"]), S.askTab);
    expect(strip.owed.at(-1)).toEqual({ kind: "open", url: "about:blank", profile: undefined, ask: 1 });
    strip = S.stepped(strip, pagesEnv(["a", "b", "t"], { t: "about:blank" }), undefined);
    expect({ stacks: strip.workspaces[0]?.columns.map(({ windows }) => windows), asks: strip.tabAsks }).toEqual({
      stacks: [["a", "t"], ["b"]],
      asks: [],
    });
    strip = act(strip, pagesEnv(["a", "b", "t"]), S.askTab, "b");
    strip = act(strip, pagesEnv(["a", "b", "t"]), S.askLapsed, 2);
    expect(strip.tabAsks).toEqual([]);
  });

  test("a closed page opens again in the stack it was in", () => {
    let strip = S.stepped(S.initial(pagesEnv([])), pagesEnv(["a"]), undefined);
    strip = act(strip, pagesEnv(["a"]), S.focus, "a");
    strip = act(strip, pagesEnv(["a"]), S.askTab);
    strip = S.stepped(strip, pagesEnv(["a", "t"], { t: "about:blank" }), undefined);
    strip = S.stepped(strip, pagesEnv(["a", "t"], { t: "https://t.example/" }), undefined);
    strip = S.stepped(strip, pagesEnv(["a"]), undefined);
    expect(strip.closed).toEqual([{ url: "https://t.example/", profile: undefined, joins: "a" }]);
    strip = paid(strip, strip.owed.length);
    strip = act(strip, pagesEnv(["a"]), S.reopen);
    expect({ closed: strip.closed, asks: strip.tabAsks, owed: strip.owed }).toEqual({
      closed: [],
      asks: [{ id: 2, key: "a", url: "https://t.example/" }],
      owed: [{ kind: "open", url: "https://t.example/", profile: undefined, ask: 2 }],
    });
  });

  test("two focus moves in one task owe both, in order, and told drops them", () => {
    let { strip, env } = opened(["a", "b", "c"]);
    strip = paid(strip, strip.owed.length);
    strip = S.warped(strip, act(strip, env, S.move, "left"));
    strip = S.warped(strip, act(strip, env, S.move, "left"));
    expect(strip.owed).toEqual([
      { kind: "focus", key: "b", warp: true },
      { kind: "focus", key: "a", warp: true },
    ]);
    expect(paid(strip, 1).owed).toEqual([{ kind: "focus", key: "a", warp: true }]);
  });

  test("the last window parked: the shell takes the keyboard; the size is kept", () => {
    let { strip, env } = opened(["a"]);
    strip = paid(strip, strip.owed.length);
    strip = act(strip, env, S.park);
    expect({ active: strip.active, owed: strip.owed, size: strip.parkedSizes.get("a") }).toEqual({
      active: undefined,
      owed: [{ kind: "shell" }],
      size: { width: 500, height: 600 },
    });
  });

  test("a fullscreen window that closes is fullscreen no more", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.toggleFullscreen);
    expect(strip.fullscreen).toEqual(["b"]);
    strip = step(strip, envOf(["a"]));
    expect(strip.fullscreen).toEqual([]);
  });

  test("an agent's window opens on its workspace, or the empty one at the end once that is gone", () => {
    let { strip, env } = opened(["a"]);
    strip = act(strip, env, S.chooseAgentWorkspace, "seat", 2);
    const origins = new Map([["g", { agent: "seat" }]]);
    strip = step(strip, { ...envOf(["a", "g"]), origins });
    expect(strips(strip).map(({ windows }) => windows)).toEqual([["a"], ["g"], []]);
    strip = step(strip, { ...envOf(["a"]), origins });
    strip = step(strip, { ...envOf(["a", "h"]), origins: new Map([["h", { agent: "seat" }]]) });
    expect({ active: strip.active, strips: strips(strip).map(({ windows }) => windows) }).toEqual({
      active: "a",
      strips: [["a"], ["h"], []],
    });
  });

  test("closing the overview gives the keyboard back to the active window", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = paid(strip, strip.owed.length);
    strip = act(strip, env, S.toggleOverview);
    strip = act(strip, env, S.toggleOverview);
    expect(strip.owed).toEqual([{ kind: "release" }, { kind: "focus", key: "b", warp: false }]);
  });

  test("a window dropped into the overview's park row is parked", () => {
    let { strip, env } = opened(["a", "b"]);
    strip = act(strip, env, S.dropped, "a", "park");
    expect({ parked: strip.parked, active: strip.active }).toEqual({ parked: ["a"], active: "b" });
  });
});

describe("payable", () => {
  test("only the last keyboard handoff is paid, and the rest in order", () => {
    const owed: S.Owed[] = [
      { kind: "focus", key: "e", warp: false },
      { kind: "release" },
      { kind: "focus", key: "a", warp: true },
      { kind: "open", url: "about:blank", profile: undefined, ask: undefined },
    ];
    expect(S.payable(owed)).toEqual([owed[1], owed[2], owed[3]]);
  });

  test("the shell taking the keyboard replaces a focus before it", () => {
    const owed: S.Owed[] = [{ kind: "focus", key: "e", warp: false }, { kind: "shell" }];
    expect(S.payable(owed)).toEqual([{ kind: "shell" }]);
  });
});

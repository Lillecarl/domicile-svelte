import { describe, expect, test } from "bun:test";

import {
  keysMove,
  browserHome,
  upDragged,
  upLifted,
  isAndroid,
  keepSlots,
  openWindowOf,
  PULL_SLOP,
  readSlots,
} from "./home";

describe("a finger on home", () => {
  const down = { startY: 600, lastY: 600, pulling: false };

  test("a small move is a tap, and pulls nothing", () => {
    const [drag, swipes] = upDragged(down, 600 - PULL_SLOP + 1);
    expect(swipes).toEqual([]);
    expect(upLifted(drag, false)).toEqual([]);
  });

  test("past the slop up it pulls the drawer, then by each move", () => {
    const [pulling, begun] = upDragged(down, 580);
    expect(begun).toEqual([
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: -20, canceled: false },
    ]);
    const [, moved] = upDragged(pulling, 500);
    expect(moved).toEqual([{ phase: "update", dy: -80, canceled: false }]);
    expect(upLifted(pulling, true)).toEqual([{ phase: "end", dy: 0, canceled: true }]);
  });

  test("a move down never begins a pull", () => {
    expect(upDragged(down, 700)[1]).toEqual([]);
  });
});

test("a Waydroid entry is an Android app; the phone's own apps are not", () => {
  expect(isAndroid("app:waydroid.com.google.android.apps.messaging.desktop")).toBe(true);
  expect(isAndroid("app:domicile-messages.desktop")).toBe(false);
  expect(isAndroid("browser")).toBe(false);
});

describe("the dock", () => {
  test("an app keeps its slot when the ranking moves", () => {
    expect(keepSlots(["browser", "app:a", "app:b"], ["app:b", "browser", "app:a"])).toEqual([
      "browser",
      "app:a",
      "app:b",
    ]);
  });

  test("a newcomer takes the slot of the app it pushed out", () => {
    expect(keepSlots(["browser", "app:a", "app:b"], ["app:c", "browser", "app:b"])).toEqual([
      "browser",
      "app:c",
      "app:b",
    ]);
  });

  test("a first dock is the ranking, and a smaller one closes up", () => {
    expect(keepSlots([], ["app:c", "browser"])).toEqual(["app:c", "browser"]);
    expect(keepSlots(["browser", "app:a", "app:b"], ["app:b", "browser"])).toEqual(["browser", "app:b"]);
  });

  test("the kept order survives a reload, and anything unreadable starts over", () => {
    expect(readSlots(JSON.stringify(["browser", "app:a"]))).toEqual(["browser", "app:a"]);
    expect(readSlots("{")).toEqual([]);
    expect(readSlots('[1, "app:a"]')).toEqual(["app:a"]);
    expect(readSlots(null)).toEqual([]);
  });
});

describe("the browser's first page", () => {
  test("is the search engine's front page", () => {
    expect(browserHome("https://duckduckgo.com/?q=%s")).toBe("https://duckduckgo.com");
    expect(browserHome("not a url %s")).toBe("about:blank");
  });
});

describe("an app that runs already", () => {
  // Most recently used first, as Recents lists them.
  const windows = [
    { key: "w1", app: "waydroid.com.android.vending" },
    { key: "w2", app: "browser" },
    { key: "w3", app: "org.gnome.Calculator.desktop" },
    { key: "w4", app: undefined },
    { key: "w5", app: "browser" },
    { key: "w6", app: "files" },
    { key: "w7", app: "waydroid.com.android.vending" },
  ];

  test("is found by its desktop entry, with or without .desktop", () => {
    expect(openWindowOf(windows, "app:waydroid.com.android.vending.desktop")).toBe("w1");
    expect(openWindowOf(windows, "app:org.gnome.Calculator.desktop")).toBe("w3");
  });

  test("the browser and Files come back to the window used last", () => {
    expect(openWindowOf(windows, "browser")).toBe("w2");
    expect(openWindowOf(windows, "files")).toBe("w6");
  });

  test("an app with no window, and a web search, open a new one", () => {
    expect(openWindowOf(windows, "app:waydroid.com.bankid.bus.desktop")).toBeUndefined();
    expect(openWindowOf(windows, "web")).toBeUndefined();
    expect(openWindowOf([], "browser")).toBeUndefined();
  });
});

describe("the keys move", () => {
  const shell = (count: number) => ({ count, to: "shell" as const });
  const app = (count: number) => ({ count, to: "app" as const });

  test("to the shell when it shows, and back to the app when it stops", () => {
    expect(keysMove(app(2), shell(2), false)).toBe("shell");
    expect(keysMove(shell(2), app(2), false)).toBe("app");
  });

  test("not again on a step that changes nothing it watches", () => {
    expect(keysMove(shell(2), shell(2), false)).toBeUndefined();
    expect(keysMove(app(2), app(3), false)).toBeUndefined();
    expect(keysMove(app(3), app(2), false)).toBeUndefined();
  });

  test("to the shell when a window closes under it, not when one opens", () => {
    expect(keysMove(shell(3), shell(2), false)).toBe("shell");
    expect(keysMove(shell(2), shell(3), false)).toBeUndefined();
  });

  test("to the shell when a login restores a window behind it", () => {
    expect(keysMove(shell(2), shell(3), true)).toBe("shell");
  });
});

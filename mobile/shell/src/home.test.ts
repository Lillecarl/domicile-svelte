import { describe, expect, test } from "bun:test";

import {
  homeTakesKeys,
  browserHome,
  homeDragged,
  homeLifted,
  isAndroid,
  keepSlots,
  launched,
  mostUsed,
  openWindowOf,
  PULL_SLOP,
  readLaunches,
  readSlots,
} from "./home";

describe("a finger on home", () => {
  const down = { startY: 600, lastY: 600, pulling: false };

  test("a small move is a tap, and pulls nothing", () => {
    const [drag, swipes] = homeDragged(down, 600 - PULL_SLOP + 1);
    expect(swipes).toEqual([]);
    expect(homeLifted(drag, false)).toEqual([]);
  });

  test("past the slop up it pulls the drawer, then by each move", () => {
    const [pulling, begun] = homeDragged(down, 580);
    expect(begun).toEqual([
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: -20, canceled: false },
    ]);
    const [, moved] = homeDragged(pulling, 500);
    expect(moved).toEqual([{ phase: "update", dy: -80, canceled: false }]);
    expect(homeLifted(pulling, true)).toEqual([{ phase: "end", dy: 0, canceled: true }]);
  });

  test("a move down never begins a pull", () => {
    expect(homeDragged(down, 700)[1]).toEqual([]);
  });
});

test("a Waydroid entry is an Android app; the phone's own apps are not", () => {
  expect(isAndroid("app:waydroid.com.google.android.apps.messaging.desktop")).toBe(true);
  expect(isAndroid("app:domicile-messages.desktop")).toBe(false);
  expect(isAndroid("browser")).toBe(false);
});

const apps = ["app:a", "app:b", "app:c", "browser"].map((key) => ({ key }));

describe("launch counts", () => {
  test("survive a reload, and anything unreadable starts over", () => {
    expect(readLaunches(JSON.stringify(launched(launched({}, "app:a"), "app:a")))).toEqual({ "app:a": 2 });
    expect(readLaunches("not json")).toEqual({});
    expect(readLaunches('{"app:a": "many", "app:b": 3}')).toEqual({ "app:b": 3 });
    expect(readLaunches(null)).toEqual({});
  });
});

describe("the dock", () => {
  test("a new phone's dock starts with the browser", () => {
    expect(mostUsed(apps, {}, 2, ["browser"]).map(({ key }) => key)).toEqual(["browser", "app:a"]);
  });

  test("fills itself from use", () => {
    const keys = mostUsed(apps, { "app:c": 3, "app:b": 1 }, 3, ["browser"]).map(({ key }) => key);
    expect(keys).toEqual(["app:c", "app:b", "browser"]);
  });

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
  const windows = [
    { key: "w1", app: "waydroid.com.android.vending" },
    { key: "w2", app: "browser" },
    { key: "w3", app: "org.gnome.Calculator.desktop" },
    { key: "w4", app: undefined },
  ];

  test("is found by its desktop entry, with or without .desktop", () => {
    expect(openWindowOf(windows, "app:waydroid.com.android.vending.desktop")).toBe("w1");
    expect(openWindowOf(windows, "app:org.gnome.Calculator.desktop")).toBe("w3");
  });

  test("the browser, Files and an app with no window open nothing", () => {
    expect(openWindowOf(windows, "browser")).toBeUndefined();
    expect(openWindowOf(windows, "files")).toBeUndefined();
    expect(openWindowOf(windows, "app:waydroid.com.bankid.bus.desktop")).toBeUndefined();
  });
});

describe("home takes the keyboard", () => {
  test("when it opens, and only while it shows", () => {
    expect(homeTakesKeys({ count: 2, shown: false }, { count: 2, shown: true }, false)).toBe(true);
    expect(homeTakesKeys({ count: 2, shown: true }, { count: 2, shown: false }, false)).toBe(false);
  });

  test("not again on a step that changes nothing it watches", () => {
    expect(homeTakesKeys({ count: 2, shown: true }, { count: 2, shown: true }, false)).toBe(false);
  });

  test("when a window closes under it, not when one opens", () => {
    expect(homeTakesKeys({ count: 3, shown: true }, { count: 2, shown: true }, false)).toBe(true);
    expect(homeTakesKeys({ count: 2, shown: true }, { count: 3, shown: true }, false)).toBe(false);
  });

  test("when a login restores a window behind it", () => {
    expect(homeTakesKeys({ count: 2, shown: true }, { count: 3, shown: true }, true)).toBe(true);
  });
});

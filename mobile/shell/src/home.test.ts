import { describe, expect, test } from "bun:test";

import { browserHome, isAndroid, keepSlots, launched, mostUsed, openWindowOf, readLaunches, readSlots } from "./home";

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

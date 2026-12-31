import { describe, expect, test } from "bun:test";

import {
  keysMove,
  browserHome,
  closedRecent,
  isAndroid,
  isAndroidWindow,
  itemOfApp,
  keepSlots,
  openWindowOf,
  readSlots,
  withModules,
} from "./home";

test("Waydroid's windows are Android's; others are not", () => {
  expect(isAndroidWindow("waydroid.com.android.contacts")).toBe(true);
  expect(isAndroidWindow("Waydroid")).toBe(true);
  expect(isAndroidWindow("foot")).toBe(false);
  expect(isAndroidWindow(undefined)).toBe(false);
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

  test("an app module is found by its page's origin, a web app by its id", () => {
    const appAt = (url: string) => (url.startsWith("domicile://app-1/") ? "domicile-phone" : undefined);
    const named = withModules(
      [
        { key: "w1", app: "", url: "domicile://app-2/" },
        { key: "w2", app: "", url: "domicile://app-1/#tel:1" },
        { key: "w3", app: "spotify", url: "https://open.spotify.com/" },
        { key: "w4", app: "foot" },
      ],
      appAt,
    );
    expect(named.map(({ app }) => app)).toEqual(["", "domicile-phone", "spotify", "foot"]);
    expect(openWindowOf(named, "app:domicile-phone.desktop")).toBe("w2");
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

test("a window's app finds its drawer item, with or without .desktop", () => {
  const items = [{ key: "browser" }, { key: "app:org.gnome.Calculator.desktop" }, { key: "app:foot" }];
  expect(itemOfApp(items, "org.gnome.Calculator")?.key).toBe("app:org.gnome.Calculator.desktop");
  expect(itemOfApp(items, "foot.desktop")?.key).toBe("app:foot");
  expect(itemOfApp(items, "browser")?.key).toBe("browser");
  expect(itemOfApp(items, "gone")).toBeUndefined();
});

test("Recents offers the recent apps whose windows are closed, newest first", () => {
  const items = [
    { key: "browser" },
    { key: "files" },
    { key: "app:org.gnome.Calculator.desktop" },
    { key: "app:foot" },
  ];
  const windows = [{ key: "w1", app: "org.gnome.Calculator" }];
  const recent = ["app:org.gnome.Calculator.desktop", "files", "app:gone.desktop", "app:foot", "browser"];
  expect(closedRecent(recent, items, windows, 2).map(({ key }) => key)).toEqual(["files", "app:foot"]);
  expect(closedRecent(recent, items, [], 10).map(({ key }) => key)).toEqual([
    "app:org.gnome.Calculator.desktop",
    "files",
    "app:foot",
    "browser",
  ]);
});

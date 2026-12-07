import { describe, expect, test } from "bun:test";

import { browserHome, launched, mostUsed, readLaunches } from "./home";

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
});

describe("the browser's first page", () => {
  test("is the search engine's front page", () => {
    expect(browserHome("https://duckduckgo.com/?q=%s")).toBe("https://duckduckgo.com");
    expect(browserHome("not a url %s")).toBe("about:blank");
  });
});

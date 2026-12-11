import { describe, expect, test } from "bun:test";

import { listSetting, parseScreens, roomOf, screensOf, settingsOf, sideOrder } from "./screens";

const page = { width: 1000, height: 500 };
const left = { name: "left", x: -1280, y: 0, width: 1280, height: 720 };
const right = { name: "right", x: 0, y: 0, width: 2560, height: 1440 };

describe("parseScreens", () => {
  test("reads a name and pairs, and keeps a bad line aside", () => {
    const { rules, bad } = parseScreens(["HDMI-A-2 role=main bar=clock,title", "DP-1 role", ""]);
    expect(rules).toEqual([
      {
        name: "HDMI-A-2",
        settings: new Map([
          ["role", "main"],
          ["bar", "clock,title"],
        ]),
      },
    ]);
    expect(bad).toEqual(["DP-1 role", ""]);
  });

  test("a value may hold =", () => {
    expect(parseScreens(["* note=a=b"]).rules[0]?.settings.get("note")).toBe("a=b");
  });
});

describe("settingsOf", () => {
  test("a later line wins, and * is every screen", () => {
    const { rules } = parseScreens(["* bar=clock", "left bar=title", "* role=off"]);
    expect(settingsOf(rules, "left")).toEqual(
      new Map([
        ["bar", "title"],
        ["role", "off"],
      ]),
    );
    expect(settingsOf(rules, "right").get("bar")).toBe("clock");
  });
});

describe("screensOf", () => {
  test("a desk with no displays is one main screen the page's size", () => {
    expect(screensOf(undefined, [], page)).toEqual([
      { name: "page", x: 0, y: 0, width: 1000, height: 500, role: "main", settings: new Map() },
    ]);
    expect(screensOf([], [], page)[0]?.role).toBe("main");
  });

  test("left to right from the page's corner; the first is main", () => {
    const screens = screensOf([right, left], [], page);
    expect(screens.map(({ name, x, role }) => [name, x, role])).toEqual([
      ["left", 0, "main"],
      ["right", 1280, "off"],
    ]);
  });

  test("role=main picks the main screen", () => {
    const { rules } = parseScreens(["right role=main"]);
    expect(screensOf([left, right], rules, page).map(({ role }) => role)).toEqual(["off", "main"]);
  });

  test("role=off skips a screen; all off leaves the first main", () => {
    expect(screensOf([left, right], parseScreens(["left role=off"]).rules, page).map(({ role }) => role)).toEqual([
      "off",
      "main",
    ]);
    expect(screensOf([left, right], parseScreens(["* role=off"]).rules, page).map(({ role }) => role)).toEqual([
      "main",
      "off",
    ]);
  });
});

test("a room is under the bar, inside the gutter", () => {
  expect(roomOf({ x: 1280, y: 0, width: 800, height: 600 }, 32, 8)).toEqual({
    x: 1288,
    y: 40,
    width: 784,
    height: 552,
  });
});

describe("listSetting", () => {
  test("splits on commas, or falls back", () => {
    const [screen] = screensOf([left], parseScreens(["left bar=clock,,title"]).rules, page);
    expect(screen && listSetting(screen, "bar", [])).toEqual(["clock", "title"]);
    expect(screen && listSetting(screen, "other", ["x"])).toEqual(["x"]);
  });
});

describe("sideOrder", () => {
  const side = ["a", "b", "c", "d"];
  test("listed names first, in list order", () => {
    expect(sideOrder(side, ["c", "a"])).toEqual(["c", "a", "b", "d"]);
  });
  test("names of the other side and repeats are dropped", () => {
    expect(sideOrder(side, ["x", "d", "d", "title"])).toEqual(["d", "a", "b", "c"]);
  });
  test("an empty list keeps the default order", () => {
    expect(sideOrder(side, [])).toEqual(side);
  });
});

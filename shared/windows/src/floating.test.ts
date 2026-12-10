import { describe, expect, test } from "bun:test";

import { floatSize, openedFloating, opensFloating, parseRules, resized } from "./floating";

const window = (desktopId: string, title = "", dialog = false) => ({ desktopId, title, dialog });

describe("parseRules", () => {
  test("an app alone, or an app and a title, either empty for any", () => {
    const { rules, bad } = parseRules(["pinentry", "^Slack$ | ^Huddle", " | ^Picture-in-Picture$", "  "]);
    expect(bad).toEqual([]);
    expect(rules.length).toBe(3);
  });

  test("a line that does not compile is named, and the rest still hold", () => {
    const { rules, bad } = parseRules(["(", "pinentry"]);
    expect(bad).toEqual(["("]);
    expect(rules.length).toBe(1);
  });
});

describe("opensFloating", () => {
  const { rules } = parseRules(["pinentry", "^Slack$ | ^Huddle", " | ^Picture-in-Picture$"]);

  test("a dialog floats with no rule", () => {
    expect(opensFloating(window("org.gnome.Nautilus", "", true), [])).toBe(true);
  });

  test("a rule floats what every pattern it gives matches", () => {
    expect(opensFloating(window("pinentry-qt"), rules)).toBe(true);
    expect(opensFloating(window("Slack", "Huddle: design"), rules)).toBe(true);
    expect(opensFloating(window("Slack", "general"), rules)).toBe(false);
    expect(opensFloating(window("firefox", "Picture-in-Picture"), rules)).toBe(true);
    expect(opensFloating(window("kitty", "fish"), rules)).toBe(false);
  });
});

describe("floatSize", () => {
  const room = { width: 1920, height: 1080 };

  test("keeps a size the window names, inside the room and above the least", () => {
    expect(floatSize({ width: 600, height: 400 }, room)).toEqual({ width: 600, height: 400 });
    expect(floatSize({ width: 4000, height: 50 }, room)).toEqual({ width: 1920, height: 120 });
  });

  test("falls back where the window names none", () => {
    expect(floatSize(undefined, room)).toEqual({ width: 480, height: 640 });
    expect(floatSize({ width: 0, height: 300 }, room)).toEqual({ width: 480, height: 300 });
  });
});

test("a resize drag grows from the bottom right, within limits", () => {
  const room = { width: 1000, height: 800 };
  expect(resized({ width: 500, height: 400 }, { x: 100, y: -50 }, room)).toEqual({ width: 600, height: 350 });
  expect(resized({ width: 500, height: 400 }, { x: -900, y: 900 }, room)).toEqual({ width: 240, height: 800 });
});

test("a window floats by how its first frame looked, or as a dialog once a parent comes", () => {
  const rules = [{ title: /^Picture/ }];
  const window = (appId: string, width: number | undefined, title: string, transientFor?: string) => ({
    appId,
    width,
    title,
    dialog: false,
    desktopId: "x",
    transientFor,
  });
  let decided = openedFloating(new Map(), [window("a", undefined, "Picture"), window("b", 100, "Main")], rules);
  expect([...decided]).toEqual([["b", false]]);
  decided = openedFloating(decided, [window("a", 100, "Picture"), window("b", 100, "Picture")], rules);
  expect([...decided]).toEqual([
    ["a", true],
    ["b", false],
  ]);
  decided = openedFloating(decided, [window("b", 100, "Main", "a")], rules);
  expect([...decided]).toEqual([["b", true]]);
});

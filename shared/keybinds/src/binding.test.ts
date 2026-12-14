import { describe, expect, test } from "bun:test";

import {
  type Binding,
  grabs,
  type Group,
  matching,
  onKeys,
  partsOf,
  partsOfEvent,
  resolve,
  shownChord,
} from "./binding";

const binding = (chord: string, label: string, group: Group = "Windows"): Binding => ({
  chord,
  group,
  label,
  run: () => undefined,
});

const bindings = [
  binding("Meta+q", "Close the window"),
  binding("Meta+Shift+H", "Move the column left", "Move"),
  binding("Meta+h", "Focus left", "Focus"),
  binding("Meta+Return", "Terminal", "Apps"),
  binding("Print", "Screenshot", "Desktop"),
];

describe("partsOf", () => {
  test("puts a shifted letter on its lower-case key", () => {
    expect(partsOf("Meta+Shift+H")).toEqual({ key: "h", modifiers: new Set(["Meta", "Shift"]) });
  });

  test("keeps a keysym name as it is", () => {
    expect(partsOf("Meta+bracketleft")).toEqual({ key: "bracketleft", modifiers: new Set(["Meta"]) });
  });
});

describe("onKeys", () => {
  const labels = (keys: ReadonlyMap<string, readonly Binding[]>) =>
    [...keys].map(([key, on]) => [key, on.map(({ label }) => label)]);

  test("finds the bindings the held modifiers fire, exactly", () => {
    expect(labels(onKeys(bindings, new Set(["Meta"])))).toEqual([
      ["q", ["Close the window"]],
      ["h", ["Focus left"]],
      ["Return", ["Terminal"]],
    ]);
  });

  test("tells Meta+Shift apart from Meta", () => {
    expect([...onKeys(bindings, new Set(["Shift", "Meta"])).keys()]).toEqual(["h"]);
  });

  test("lists every binding on a key while nothing is held", () => {
    expect(labels(onKeys(bindings, new Set())).find(([key]) => key === "h")).toEqual([
      "h",
      ["Move the column left", "Focus left"],
    ]);
  });
});

describe("matching", () => {
  test("finds by every word, in group order", () => {
    expect(matching(bindings, "left").map(({ label }) => label)).toEqual(["Focus left", "Move the column left"]);
  });

  test("finds by the chord as it is shown", () => {
    expect(matching([binding("Meta+bracketleft", "Take in")], "meta + [").map(({ label }) => label)).toEqual([
      "Take in",
    ]);
  });

  test("lists everything for no query", () => {
    expect(matching(bindings, " ").length).toBe(bindings.length);
  });
});

describe("shownChord", () => {
  test("writes symbol keysyms as their characters", () => {
    expect(shownChord("Meta+Shift+question")).toBe("Meta + Shift + ?");
  });

  test("names the media keys as their labels read", () => {
    expect(shownChord("XF86AudioRaiseVolume")).toBe("Volume Up");
    expect(shownChord("XF86AudioMicMute")).toBe("Mic Mute");
  });
});

describe("resolve", () => {
  const inTable = (chord: string, label: string, table: string): Binding => ({
    ...binding(chord, label),
    table,
  });
  const tabled = [
    binding("Meta+Return", "Terminal", "Apps"),
    binding("Meta+q", "Close the window"),
    inTable("Meta+Return", "Choose the window", "overview"),
    inTable("Return", "Choose the window", "overview"),
    inTable("h", "Go left", "window"),
  ];
  const label = (found: Binding | undefined) => found?.label;

  test("with no table open, a chord runs its binding in the root table", () => {
    expect(label(resolve(tabled, "Meta+Return", []))).toBe("Terminal");
    expect(label(resolve(tabled, "Return", []))).toBeUndefined();
  });

  test("an open table's binding wins over the root's", () => {
    expect(label(resolve(tabled, "Meta+Return", [{ name: "overview" }]))).toBe("Choose the window");
  });

  test("a chord an open table does not have falls through to the root", () => {
    expect(label(resolve(tabled, "Meta+q", [{ name: "overview" }]))).toBe("Close the window");
  });

  test("a table that swallows keeps every chord it does not have from the tables under it", () => {
    expect(resolve(tabled, "Meta+q", [{ name: "window", swallows: true }])).toBeUndefined();
    expect(label(resolve(tabled, "h", [{ name: "window", swallows: true }]))).toBe("Go left");
  });

  test("the table opened last is asked first", () => {
    const both = [...tabled, inTable("Meta+Return", "Run it", "explorer")];
    expect(label(resolve(both, "Meta+Return", [{ name: "overview" }, { name: "explorer" }]))).toBe("Run it");
    expect(label(resolve(both, "Meta+Return", [{ name: "explorer" }, { name: "overview" }]))).toBe("Choose the window");
  });
});

const press = (
  key: string,
  code: string,
  held: { meta?: boolean; ctrl?: boolean; alt?: boolean; shift?: boolean } = {},
) => ({
  key,
  code,
  metaKey: held.meta ?? false,
  ctrlKey: held.ctrl ?? false,
  altKey: held.alt ?? false,
  shiftKey: held.shift ?? false,
});

describe("partsOfEvent", () => {
  test("names keys as keysyms", () => {
    expect(partsOfEvent(press("Enter", "Enter", { meta: true }))).toEqual({
      key: "Return",
      modifiers: new Set(["Meta"]),
    });
    expect(partsOfEvent(press("ArrowLeft", "ArrowLeft"))).toEqual({ key: "Left", modifiers: new Set() });
    expect(partsOfEvent(press(" ", "Space", { meta: true, shift: true }))).toEqual({
      key: "space",
      modifiers: new Set(["Meta", "Shift"]),
    });
  });

  test("puts a shifted character on its key", () => {
    expect(partsOfEvent(press("H", "KeyH", { meta: true, shift: true })).key).toBe("h");
    expect(partsOfEvent(press("<", "Comma", { meta: true, shift: true })).key).toBe("comma");
    expect(partsOfEvent(press("!", "Digit1", { meta: true, shift: true })).key).toBe("1");
  });
});

describe("grabs", () => {
  const chords = bindings.map(({ chord }) => chord);

  test("matches the chord a press is, modifiers exactly", () => {
    expect(grabs(chords, press("Enter", "Enter", { meta: true }))).toBe(true);
    expect(grabs(chords, press("H", "KeyH", { meta: true, shift: true }))).toBe(true);
    expect(grabs(chords, press("PrintScreen", "PrintScreen"))).toBe(true);
  });

  test("leaves a press no chord grabs", () => {
    expect(grabs(chords, press("Enter", "Enter"))).toBe(false);
    expect(grabs(chords, press("Enter", "Enter", { meta: true, shift: true }))).toBe(false);
    expect(grabs(chords, press("h", "KeyH"))).toBe(false);
  });
});

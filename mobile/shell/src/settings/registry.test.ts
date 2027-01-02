import { describe, expect, test } from "bun:test";

import {
  actionTapped,
  type Entry,
  fitted,
  offTrack,
  onTrack,
  type Page,
  ROOT,
  search,
  sections,
  shown,
  track,
  trail,
} from "./registry";

const pages: Page[] = [
  { id: ROOT, title: "Settings" },
  { id: "display", title: "Display", parent: ROOT },
  { id: "lock", title: "Lock screen", parent: ROOT },
  { id: "pin", title: "PIN", parent: "lock" },
];
const entry = (key: string, page: string, title: string, extra: Partial<Entry> = {}): Entry => ({
  key,
  page,
  title,
  control: { kind: "toggle" },
  value: () => false,
  ...extra,
});
const entries = [
  entry("touches", "display", "Touch circle", { words: "finger indicator" }),
  entry("size", "display", "Display size", { words: "scale zoom text" }),
  entry("pad", "pin", "Number pad"),
  entry("go-display", ROOT, "Display", { control: { kind: "page", page: "display" } }),
];

describe("actionTapped", () => {
  test("an action with a question asks first and runs on the next tap", () => {
    const first = actionTapped(false, "Tap again");
    expect(first).toEqual({ run: false, asking: true });
    expect(actionTapped(first.asking, "Tap again")).toEqual({ run: true, asking: false });
  });

  test("an action without a question runs at once", () => {
    expect(actionTapped(false, undefined)).toEqual({ run: true, asking: false });
  });
});

describe("trail", () => {
  test("names the pages from the root down, the root left out", () => {
    expect(trail(pages, "pin")).toEqual(["Lock screen", "PIN"]);
    expect(trail(pages, ROOT)).toEqual([]);
  });
});

describe("sections", () => {
  test("groups a page's entries under their headers, in the order each header first comes", () => {
    const grouped = sections([
      entry("a", "p", "A"),
      entry("b", "p", "B", { section: "Two" }),
      entry("c", "p", "C"),
      entry("d", "p", "D", { section: "Two" }),
    ]);
    expect(grouped.map(({ title, entries }) => [title, entries.map(({ key }) => key)])).toEqual([
      [undefined, ["a", "c"]],
      ["Two", ["b", "d"]],
    ]);
    expect(sections([])).toEqual([]);
  });

  test("a page's order puts its headers first, the rest after in the order they come", () => {
    const grouped = sections(
      [
        entry("a", "p", "A", { section: "Late" }),
        entry("b", "p", "B", { section: "Two" }),
        entry("c", "p", "C", { section: "One" }),
        entry("d", "p", "D"),
      ],
      ["One", "Two"],
    );
    expect(grouped.map(({ title }) => title)).toEqual([undefined, "One", "Two", "Late"]);
  });
});

describe("track", () => {
  const plain = { kind: "slider", min: 0, max: 100, step: 5 } as const;
  const stopped = { ...plain, max: 300, stops: [0, 5, 30, 300] } as const;

  test("a plain slider's track is its values", () => {
    expect(track(plain)).toEqual({ min: 0, max: 100, step: 5 });
    expect(onTrack(plain, 40)).toBe(40);
    expect(offTrack(plain, 40)).toBe(40);
  });

  test("with stops the track steps over them evenly, a value at its nearest stop", () => {
    expect(track(stopped)).toEqual({ min: 0, max: 3, step: 1 });
    expect(onTrack(stopped, 30)).toBe(2);
    expect(onTrack(stopped, 20)).toBe(2);
    expect(onTrack(stopped, 1000)).toBe(3);
    expect(offTrack(stopped, 1)).toBe(5);
    expect(offTrack(stopped, 3)).toBe(300);
  });
});

describe("search", () => {
  test("finds by title, words and page, title matches first, page links left out", () => {
    expect(search(entries, pages, "display").map(({ key }) => key)).toEqual(["size", "touches"]);
    expect(search(entries, pages, "finger").map(({ key }) => key)).toEqual(["touches"]);
    expect(search(entries, pages, "lock pad").map(({ key }) => key)).toEqual(["pad"]);
    expect(search(entries, pages, "  ")).toEqual([]);
  });

  test("ignores case and accents", () => {
    expect(search(entries, pages, "TÖUCH").map(({ key }) => key)).toEqual(["touches"]);
  });
});

describe("shown", () => {
  test("reads each kind of value", () => {
    expect(shown({ kind: "toggle" }, true)).toBe("On");
    expect(shown({ kind: "choice", choices: [{ value: "left", label: "Left hand" }] }, "left")).toBe("Left hand");
    expect(shown({ kind: "stepper", min: 0, max: 9, step: 1, unit: "px" }, 4)).toBe("4 px");
    const images = { kind: "file", filter: { name: "Images", extensions: ["png"] } } as const;
    expect(shown(images, "/home/me/Pictures/sea.png")).toBe("sea.png");
    expect(shown(images, "")).toBe("None");
    expect(shown({ kind: "slider", min: 0, max: 1, step: 0.1, format: (v) => `${v * 100} %` }, 0.5)).toBe("50 %");
    expect(shown({ kind: "lines" }, [])).toBe("None");
    expect(shown({ kind: "lines" }, ["a", "b"])).toBe("2 set");
  });
});

describe("fitted", () => {
  test("holds a typed number to the limits and the step", () => {
    expect(fitted({ min: 0, max: 100, step: 5 }, 42)).toBe(40);
    expect(fitted({ min: 0, max: 100, step: 5 }, 130)).toBe(100);
    expect(fitted({ min: 0, max: 1, step: 0.05 }, 0.333)).toBe(0.35);
  });
});

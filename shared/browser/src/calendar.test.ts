import { expect, test } from "bun:test";

import { day, format, formatTime, parse, parseHex, timeParts, toHex, toHsv, within } from "./calendar";

test("values read and write back", () => {
  for (const [kind, value] of [
    ["date", "2026-11-06"],
    ["month", "2026-11"],
    ["week", "2026-W45"],
    ["week", "2026-W53"],
    ["datetime-local", "2026-02-28T13:45"],
  ] as const) {
    const of = parse(kind, value);
    expect(of === undefined ? undefined : format(kind, of, "13:45")).toBe(value);
  }
});

test("what names no day is none", () => {
  for (const [kind, value] of [
    ["date", ""],
    ["date", "2026-02-30"],
    ["month", "2026-13"],
    ["week", "2025-W53"],
  ] as const) {
    expect(parse(kind, value)).toBeUndefined();
  }
});

test("bounds hold, and an unreadable one does not", () => {
  expect(within("date", day(2026, 1, 2), "2026-01-03", "")).toBe(false);
  expect(within("date", day(2026, 1, 3), "2026-01-03", "x")).toBe(true);
});

test("times, with seconds where they have them", () => {
  expect(timeParts("2026-01-01T09:05")).toEqual([9, 5]);
  expect(timeParts("09:05:07")).toEqual([9, 5, 7]);
  expect(formatTime([9, 5, 7])).toBe("09:05:07");
  expect(timeParts("")).toEqual([12, 0]);
});

test("colors read and write back", () => {
  for (const hex of ["#000000", "#ffffff", "#1971c2", "#ff0080", "#808080"]) {
    expect(toHex(toHsv(hex))).toBe(hex);
  }
  expect(parseHex(" 1971C2 ")).toBe("#1971c2");
  expect(parseHex("red")).toBeUndefined();
});

import { describe, expect, test } from "bun:test";
import type { Notification } from "@domicile-desktop/sdk/notification";

import {
  ago,
  arrivals,
  headHidden,
  heardHeads,
  type HeadsReport,
  initialHeads,
  toastMs,
  toasts,
  unread,
  upOf,
} from "./toasting";

const at = (id: number, time: number) => ({ id, time });

describe("arrivals", () => {
  test("the first list is history", () => {
    expect(arrivals(undefined, [at(1, 10)])).toEqual([]);
  });
  test("a new id arrives", () => {
    expect(arrivals([at(1, 10)], [at(1, 10), at(2, 20)])).toEqual([at(2, 20)]);
  });
  test("a replaced one arrives again", () => {
    expect(arrivals([at(1, 10)], [at(1, 30)])).toEqual([at(1, 30)]);
  });
  test("a cleared one is no arrival", () => {
    expect(arrivals([at(1, 10), at(2, 20)], [at(2, 20)])).toEqual([]);
  });
});

describe("toastMs", () => {
  test("the sender decides, with a floor", () => {
    expect(toastMs({ timeoutMs: 9000, urgency: "normal" })).toBe(9000);
    expect(toastMs({ timeoutMs: 1, urgency: "normal" })).toBe(2000);
  });
  test("none asked has a default", () => {
    expect(toastMs({ timeoutMs: undefined, urgency: "low" })).toBe(6000);
  });
  test("zero and critical stay up", () => {
    expect(toastMs({ timeoutMs: 0, urgency: "normal" })).toBeUndefined();
    expect(toastMs({ timeoutMs: 3000, urgency: "critical" })).toBeUndefined();
  });
});

test("only critical ones show while paused", () => {
  expect(toasts({ urgency: "normal" }, true)).toBe(false);
  expect(toasts({ urgency: "critical" }, true)).toBe(true);
  expect(toasts({ urgency: "low" }, false)).toBe(true);
});

test("unread counts what came after the history was last open", () => {
  expect(unread([at(1, 10), at(2, 20)], 10)).toBe(1);
});

test("ago", () => {
  const now = new Date(100 * 3_600_000);
  expect(ago(now.getTime() - 5_000, now)).toBe("now");
  expect(ago(now.getTime() - 5 * 60_000, now)).toBe("5 min");
  expect(ago(now.getTime() - 3 * 3_600_000, now)).toBe("3 h");
});

test("ago past a day names the day and the time", () => {
  const now = new Date(2026, 11, 11, 19, 30);
  const clock = (at: Date) => at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const yesterday = new Date(2026, 11, 10, 13, 0);
  expect(ago(yesterday.getTime(), now)).toBe(`yesterday ${clock(yesterday)}`);
  const monday = new Date(2026, 11, 7, 9, 5);
  expect(ago(monday.getTime(), now)).toBe(`${monday.toLocaleDateString([], { weekday: "short" })} ${clock(monday)}`);
  const november = new Date(2026, 10, 20, 8, 0);
  expect(ago(november.getTime(), now)).toBe(
    `${november.toLocaleDateString([], { day: "numeric", month: "short" })} ${clock(november)}`,
  );
});

const note = (id: number, time: number): Notification => ({
  id,
  appName: "app",
  summary: `n${id}`,
  body: "",
  icon: undefined,
  urgency: "normal",
  actions: [],
  clickable: false,
  timeoutMs: undefined,
  time,
  browserWindow: undefined,
});
const told = (list: readonly Notification[], fields: Partial<HeadsReport> = {}): HeadsReport => ({
  list,
  toasting: true,
  down: false,
  paused: false,
  isPrivate: () => false,
  ...fields,
});

describe("heads", () => {
  test("an arrival toasts while toasting, and only goes to the history otherwise", () => {
    const base = heardHeads(initialHeads, told([]));
    expect(heardHeads(base, told([note(1, 10)])).up).toEqual(["1:10"]);
    expect(heardHeads(base, told([note(1, 10)], { toasting: false })).up).toEqual([]);
  });

  test("down takes every toast down, with or without a new list", () => {
    const up = heardHeads(heardHeads(initialHeads, told([])), told([note(1, 10)]));
    expect(heardHeads(up, told(up.before ?? [], { down: true })).up).toEqual([]);
  });

  test("the toasts up, newest first, hidden ones gone", () => {
    const up = heardHeads(heardHeads(initialHeads, told([])), told([note(1, 10), note(2, 20), note(3, 30)]));
    expect(upOf(headHidden(up, "2:20"), 5).map(({ id }) => id)).toEqual([3, 1]);
    expect(upOf(up, 1).map(({ id }) => id)).toEqual([3]);
  });
});

import { expect, test } from "bun:test";
import type { Notification } from "@domicile-desktop/sdk/notification";

import { type Bell, hidden, initialBell, pausedAs, type Report, reported, toggled } from "./bell";

const note = (id: number, time: number, fields: Partial<Notification> = {}): Notification => ({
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
  ...fields,
});

const fresh = initialBell({ seen: 0, pause: undefined, grouping: "newest" });
const report = (list: readonly Notification[] | undefined, fields: Partial<Report> = {}): Report => ({
  list,
  locked: false,
  quiet: false,
  isPrivate: () => false,
  ...fields,
});
const after = (bell: Bell, ...lists: (readonly Notification[])[]) =>
  lists.reduce((now, list) => reported(now, report(list)), bell);

test("the first list is history and toasts nothing", () => {
  expect(after(fresh, [note(1, 10)]).up).toEqual([]);
});

test("an arrival toasts, and a repeat of the same list does not", () => {
  const first = [note(1, 10)];
  const second = [note(1, 10), note(2, 20)];
  const bell = after(fresh, first, second);
  expect(bell.up).toEqual(["2:20"]);
  expect(reported(bell, report(second))).toBe(bell);
});

test("a replaced notification toasts again under its new time", () => {
  expect(after(fresh, [note(1, 10)], [note(1, 30)]).up).toEqual(["1:30"]);
});

test("quiet and locked arrivals are only in the history", () => {
  const base = after(fresh, []);
  expect(reported(base, report([note(1, 10)], { quiet: true })).up).toEqual([]);
  expect(reported(base, report([note(1, 10)], { locked: true })).up).toEqual([]);
});

test("locking takes the toasts and the history down, and still marks private arrivals", () => {
  const open = toggled(after(fresh, [], [note(1, 10)]));
  const locked = reported(
    open,
    report([note(1, 10), note(2, 20, { browserWindow: "w" })], {
      locked: true,
      isPrivate: (id) => id === "w",
    }),
  );
  expect(locked.open).toBe(false);
  expect(locked.fromPrivate.has(2)).toBe(true);
});

test("opening the history takes the toasts down and reads everything, later arrivals too", () => {
  const opened = toggled(after(fresh, [], [note(1, 10)]));
  expect(opened.up).toEqual([]);
  expect(opened.seen).toBe(10);
  const later = reported(opened, report([note(1, 10), note(2, 20)]));
  expect(later.seen).toBe(20);
  expect(later.up).toEqual([]);
});

test("a pause holds back all but critical toasts", () => {
  const paused = pausedAs(after(fresh, []), { until: undefined });
  const bell = reported(paused, report([note(1, 10), note(2, 20, { urgency: "critical" })]));
  expect(bell.up).toEqual(["2:20"]);
});

test("two hides in one task both land", () => {
  const bell = after(fresh, [], [note(1, 10), note(2, 20)]);
  expect(hidden(hidden(bell, "1:10"), "2:20").up).toEqual([]);
});

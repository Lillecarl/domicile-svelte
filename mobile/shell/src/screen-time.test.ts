import { describe, expect, test } from "bun:test";

import { credited, dayOf, KEEP_DAYS, kept, perDay, readScreenTime, spoken, totals } from "./screen-time";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const MINUTE = 60_000;

describe("credited", () => {
  test("adds the span to the app's day", () => {
    const once = credited({}, "firefox", at(29, 10), at(29, 10, 5));
    expect(credited(once, "firefox", at(29, 11), at(29, 11, 2))).toEqual({ "2026-12-29": { firefox: 7 * MINUTE } });
  });

  test("splits a span at local midnight", () => {
    expect(credited({}, "phone", at(28, 23, 50), at(29, 0, 20))).toEqual({
      "2026-12-28": { phone: 10 * MINUTE },
      "2026-12-29": { phone: 20 * MINUTE },
    });
  });

  test("an empty or backwards span changes nothing", () => {
    const time = { "2026-12-29": { phone: MINUTE } };
    expect(credited(time, "phone", at(29, 10), at(29, 10))).toBe(time);
    expect(credited(time, "phone", at(29, 10), at(29, 9))).toBe(time);
  });
});

test("kept drops days older than the last 30", () => {
  const today = new Date(at(29, 12));
  const time = { "2026-11-29": { a: 1 }, "2026-11-30": { a: 2 }, "2026-12-29": { a: 3 } };
  expect(Object.keys(kept(time, today))).toEqual(["2026-11-30", "2026-12-29"]);
  expect(KEEP_DAYS).toBe(30);
});

test("totals sum each app over the days asked, most used first", () => {
  const time = {
    "2026-12-27": { a: 9 * MINUTE },
    "2026-12-28": { a: MINUTE, b: 5 * MINUTE },
    "2026-12-29": { b: MINUTE },
  };
  const today = new Date(at(29, 12));
  expect(totals(time, today, 1)).toEqual([{ app: "b", ms: MINUTE }]);
  expect(totals(time, today, 3)).toEqual([
    { app: "a", ms: 10 * MINUTE },
    { app: "b", ms: 6 * MINUTE },
  ]);
});

test("perDay lists each day of the span, oldest first, unused days at 0", () => {
  const time = { "2026-12-29": { a: MINUTE, b: MINUTE } };
  expect(perDay(time, new Date(at(29, 12)), 3)).toEqual([
    { day: "2026-12-27", ms: 0 },
    { day: "2026-12-28", ms: 0 },
    { day: "2026-12-29", ms: 2 * MINUTE },
  ]);
});

test("readScreenTime keeps well-formed days and starts over on anything else", () => {
  expect(readScreenTime(null)).toEqual({});
  expect(readScreenTime("not json")).toEqual({});
  expect(readScreenTime("[1]")).toEqual({});
  expect(readScreenTime('{"2026-12-29": {"a": 5, "b": "x", "c": -1}, "x": 3}')).toEqual({ "2026-12-29": { a: 5 } });
});

test("dayOf is the local date", () => {
  expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
});

test("spoken says hours and minutes", () => {
  expect(spoken(30_000)).toBe("< 1 min");
  expect(spoken(12 * MINUTE)).toBe("12 min");
  expect(spoken(65 * MINUTE)).toBe("1 h 5 min");
  expect(spoken(120 * MINUTE)).toBe("2 h");
});

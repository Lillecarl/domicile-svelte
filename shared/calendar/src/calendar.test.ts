import { expect, test } from "bun:test";

import { addMonths, day, weekOf, weeksOf } from "./calendar";

const iso = (of: Date | undefined) => of?.toISOString().slice(0, 10);

test("a week may belong to the year before", () => {
  expect(weekOf(day(2027, 1, 1))).toEqual({ year: 2026, week: 53 });
});

test("a month is whole weeks from Monday", () => {
  const weeks = weeksOf(day(2026, 11, 6));
  expect(weeks.length).toBe(6);
  expect(iso(weeks[0]?.[0])).toBe("2026-10-26");
  expect(iso(weeks[5]?.[6])).toBe("2026-12-06");
  expect(weeksOf(day(2027, 2, 1)).length).toBe(4);
});

test("a month later is never past its end", () => {
  expect(iso(addMonths(day(2026, 1, 31), 1))).toBe("2026-02-28");
  expect(iso(addMonths(day(2026, 1, 31), -2))).toBe("2025-11-30");
});

import { describe, expect, test } from "bun:test";

import { pauseEnd, pausedFor, pauseHolds, readPause, writePause } from "./pause";

const at = (hour: number, minute = 0, day = 30) => new Date(2026, 10, day, hour, minute).getTime();

describe("pauseEnd", () => {
  test("an hour ends an hour on", () => {
    expect(pauseEnd("hour", at(21, 15))).toBe(at(22, 15));
  });

  test("tomorrow ends at 8 the next morning, even after midnight", () => {
    expect(pauseEnd("morning", at(21))).toBe(at(8, 0, 31));
    expect(pauseEnd("morning", at(1))).toBe(at(8, 0, 31));
  });

  test("until resumed has no end", () => {
    expect(pauseEnd("resumed", at(21))).toBeUndefined();
  });
});

describe("pauseHolds", () => {
  test("no pause holds nothing back", () => {
    expect(pauseHolds(undefined, at(12))).toBe(false);
  });

  test("a pause holds until its end, and one until resumed always", () => {
    expect(pauseHolds({ until: at(13) }, at(12))).toBe(true);
    expect(pauseHolds({ until: at(13) }, at(13))).toBe(false);
    expect(pauseHolds({ until: undefined }, at(12))).toBe(true);
  });
});

describe("pausedFor", () => {
  test("says until when, and tomorrow when the end is another day", () => {
    expect(pausedFor({ until: undefined }, at(12))).toBe("Paused");
    expect(pausedFor({ until: at(13, 5) }, at(12))).toMatch(/^Paused until 13:05$|^Paused until 1:05\sPM$/u);
    expect(pausedFor({ until: at(8, 0, 31) }, at(21))).toStartWith("Paused until tomorrow, ");
  });
});

describe("stored", () => {
  test("round-trips, and an empty value is a pause until resumed", () => {
    expect(readPause(writePause({ until: at(13) }))).toEqual({ until: at(13) });
    expect(readPause(writePause({ until: undefined }))).toEqual({ until: undefined });
    expect(readPause("")).toEqual({ until: undefined });
  });

  test("nothing stored, or nonsense, is no pause", () => {
    expect(readPause(null)).toBeUndefined();
    expect(readPause("soon")).toBeUndefined();
  });
});

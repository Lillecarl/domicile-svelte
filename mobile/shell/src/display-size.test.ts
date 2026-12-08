import { describe, expect, test } from "bun:test";

import { atScale, readScale } from "./display-size";

describe("display size", () => {
  test("a kept scale in range reads back", () => {
    expect(readScale("2.75")).toBe(2.75);
  });

  test("nothing kept, junk or out of range is none", () => {
    expect(readScale(null)).toBeUndefined();
    expect(readScale("big")).toBeUndefined();
    expect(readScale("9")).toBeUndefined();
  });

  test("a length measured at 2.5 shrinks in CSS pixels at a larger scale", () => {
    expect(atScale(72, 2.5, 3)).toBe(60);
    expect(atScale(36, 2.5, 2.5)).toBe(36);
  });

  test("no measuring scale, or no scale yet, keeps the length", () => {
    expect(atScale(72, 0, 3)).toBe(72);
    expect(atScale(72, 2.5, undefined)).toBe(72);
  });
});

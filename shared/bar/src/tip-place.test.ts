import { describe, expect, test } from "bun:test";

import { GAP, tipLeft } from "./tip-place";

describe("tipLeft", () => {
  test("a tip is centred under its item", () => {
    expect(tipLeft(500, 20, 100, 1920)).toBe(460);
  });
  test("a tip near the left edge stays inside the screen", () => {
    expect(tipLeft(10, 20, 100, 1920)).toBe(GAP);
  });
  test("a tip near the right edge stays inside the screen", () => {
    expect(tipLeft(1900, 20, 100, 1920)).toBe(1920 - 100 - GAP);
  });
});

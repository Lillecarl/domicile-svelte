import { describe, expect, test } from "bun:test";

import { levelAt, positionOf } from "./brightness";

describe("brightness", () => {
  test("the ends are the dimmest light and full", () => {
    expect(levelAt(0, 4095)).toBe(1);
    expect(levelAt(100, 4095)).toBe(4095);
  });

  test("halfway is a quarter of the backlight", () => {
    expect(levelAt(50, 4096)).toBe(1024);
    expect(positionOf(1024, 4096)).toBe(50);
  });

  test("out of range clamps", () => {
    expect(levelAt(150, 100)).toBe(100);
    expect(positionOf(500, 100)).toBe(100);
    expect(positionOf(10, 0)).toBe(0);
  });
});

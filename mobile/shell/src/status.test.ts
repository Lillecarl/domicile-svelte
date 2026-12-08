import { describe, expect, test } from "bun:test";

import { cellIcon, wifiIcon } from "./status";

describe("status icons", () => {
  test("cellular bars follow the signal; no service while unregistered", () => {
    expect(cellIcon(undefined)).toBe("\u{f0783}");
    expect(cellIcon(0)).toBe("\u{f08bf}");
    expect(cellIcon(20)).toBe("\u{f08bc}");
    expect(cellIcon(50)).toBe("\u{f08bd}");
    expect(cellIcon(100)).toBe("\u{f08be}");
  });

  test("Wi-Fi in quarters, full at 1", () => {
    expect(wifiIcon(0)).toBe("\u{f091f}");
    expect(wifiIcon(0.6)).toBe("\u{f0925}");
    expect(wifiIcon(1)).toBe("\u{f0928}");
  });
});

import { describe, expect, test } from "bun:test";

import { fitWidth, frameBox } from "./capture";

describe("the photo's crop", () => {
  test("maps the guide to the frame a portrait view covers", () => {
    // A 1920x1440 frame covering a 432x936 view: scale 0.65, so the frame
    // shows 1248 px wide and 408 view px are cut off each side. A guide
    // 389x245 at (21.6, 252) covers frame x 661..1259, y 388..765.
    const box = frameBox(
      { width: 1920, height: 1440 },
      { width: 432, height: 936 },
      { x: 21.6, y: 252, width: 389, height: 245 },
      0,
    );
    expect(box).toEqual({ x: 661, y: 388, width: 598, height: 377 });
  });

  test("grows by the margin and stays inside the frame", () => {
    const box = frameBox(
      { width: 1000, height: 1000 },
      { width: 100, height: 100 },
      { x: 0, y: 40, width: 100, height: 20 },
      0.1,
    );
    expect(box).toEqual({ x: 0, y: 380, width: 1000, height: 240 });
  });

  test("scales a wide crop down to the photo width, never up", () => {
    expect(fitWidth({ width: 2000, height: 1260 }, 1000)).toEqual({ width: 1000, height: 630 });
    expect(fitWidth({ width: 598, height: 377 }, 1000)).toEqual({ width: 598, height: 377 });
  });
});

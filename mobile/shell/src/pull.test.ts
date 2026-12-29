import { describe, expect, test } from "bun:test";

import { alongOf, FLING_STALE_MS, pressedAt, PULL_SLOP, pullDragged, pullLifted, SLIDE_CLEAR, slidOff } from "./pull";

describe("a finger pulling up, on home", () => {
  const down = pressedAt(600, 0, 0);

  test("a small move is a tap, and pulls nothing", () => {
    const [drag, pulls] = pullDragged(down, 600 - PULL_SLOP + 1, 0, 10, "up");
    expect(pulls).toEqual([]);
    expect(pullLifted(drag, false, 20)).toEqual([]);
  });

  test("past the slop up it pulls, then by each move", () => {
    const [pulling, begun] = pullDragged(down, 580, 0, 10, "up");
    expect(begun).toEqual([
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: -20, canceled: false },
    ]);
    const [, moved] = pullDragged(pulling, 500, 0, 20, "up");
    expect(moved).toEqual([{ phase: "update", dy: -80, canceled: false }]);
    expect(pullLifted(pulling, true, 10)).toEqual([{ phase: "end", dy: 0, canceled: true, speed: -1 }]);
  });

  test("a lift says how fast the finger left, and a finger held still leaves at rest", () => {
    const [pulling] = pullDragged(down, 580, 0, 10, "up");
    const [flying] = pullDragged(pulling, 500, 0, 20, "up");
    expect(pullLifted(flying, false, 25)).toEqual([{ phase: "end", dy: 0, canceled: false, speed: -4.5 }]);
    expect(pullLifted(flying, false, 21 + FLING_STALE_MS)).toEqual([
      { phase: "end", dy: 0, canceled: false, speed: 0 },
    ]);
  });

  test("a move down never begins a pull up", () => {
    expect(pullDragged(down, 700, 0, 10, "up")[1]).toEqual([]);
  });

  test("a finger going sideways first is another gesture's, and never pulls after", () => {
    const [across, none] = pullDragged(down, 595, PULL_SLOP, 10, "up");
    expect(none).toEqual([]);
    expect(pullDragged(across, 500, PULL_SLOP, 20, "up")[1]).toEqual([]);
    expect(pullLifted(across, false, 30)).toEqual([]);
  });

  test("a pull up that drifts sideways still pulls", () => {
    expect(pullDragged(down, 580, 15, 10, "up")[1]).toHaveLength(2);
  });
});

describe("a finger pulling down, on the drawer", () => {
  const down = pressedAt(300, 0, 0);

  test("a move up never begins a pull down", () => {
    expect(pullDragged(down, 200, 0, 10, "down")[1]).toEqual([]);
  });

  test("past the slop down it pulls, and a move back up still follows", () => {
    const [pulling, begun] = pullDragged(down, 300 + PULL_SLOP, 0, 10, "down");
    expect(begun).toEqual([
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: PULL_SLOP, canceled: false },
    ]);
    const [, back] = pullDragged(pulling, 290, 0, 20, "down");
    expect(back).toEqual([{ phase: "update", dy: -(PULL_SLOP + 10), canceled: false }]);
  });
});

describe("a finger sliding a notification sideways", () => {
  const press = { x: 200, y: 400 };
  const down = pressedAt(...alongOf(press, "sideways"), 0);
  const to = (x: number, y: number, t: number) => pullDragged(down, ...alongOf({ x, y }, "sideways"), t, "sideways");

  test("it follows the horizontal axis", () => {
    expect(alongOf(press, "sideways")).toEqual([200, 400]);
    expect(alongOf(press, "up")).toEqual([400, 200]);
  });

  test("past the slop either way it slides", () => {
    expect(to(200 + PULL_SLOP, 400, 10)[1]).toEqual([
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: PULL_SLOP, canceled: false },
    ]);
    expect(to(200 - PULL_SLOP, 400, 10)[1]).toEqual([
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: -PULL_SLOP, canceled: false },
    ]);
  });

  test("a scroll up or down never slides it", () => {
    const [scrolling] = to(205, 400 - PULL_SLOP, 10);
    expect(scrolling.refused).toBe(true);
    expect(pullDragged(scrolling, 300, 380, 20, "sideways")[1]).toEqual([]);
  });
});

describe("a slid notification let go", () => {
  const width = 400;
  const lifted = (speed: number, canceled = false) => ({ phase: "end" as const, dy: 0, canceled, speed });

  test("a slow lift clears it only past its share of the width, either way", () => {
    expect(slidOff(width * SLIDE_CLEAR + 1, width, lifted(0))).toBe(true);
    expect(slidOff(-(width * SLIDE_CLEAR + 1), width, lifted(0))).toBe(true);
    expect(slidOff(width * SLIDE_CLEAR - 1, width, lifted(0))).toBe(false);
  });

  test("a fling clears it toward the side it flies, and one back keeps it", () => {
    expect(slidOff(30, width, lifted(1))).toBe(true);
    expect(slidOff(-30, width, lifted(-1))).toBe(true);
    expect(slidOff(200, width, lifted(-1))).toBe(false);
  });

  test("a canceled slide keeps it", () => {
    expect(slidOff(300, width, lifted(0, true))).toBe(false);
  });
});

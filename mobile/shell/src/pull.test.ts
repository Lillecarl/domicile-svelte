import { describe, expect, test } from "bun:test";

import { pressedAt, PULL_SLOP, pullDragged, pullLifted } from "./pull";

describe("a finger pulling up, on home", () => {
  const down = pressedAt(600);

  test("a small move is a tap, and pulls nothing", () => {
    const [drag, pulls] = pullDragged(down, 600 - PULL_SLOP + 1, "up");
    expect(pulls).toEqual([]);
    expect(pullLifted(drag, false)).toEqual([]);
  });

  test("past the slop up it pulls, then by each move", () => {
    const [pulling, begun] = pullDragged(down, 580, "up");
    expect(begun).toEqual([
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: -20, canceled: false },
    ]);
    const [, moved] = pullDragged(pulling, 500, "up");
    expect(moved).toEqual([{ phase: "update", dy: -80, canceled: false }]);
    expect(pullLifted(pulling, true)).toEqual([{ phase: "end", dy: 0, canceled: true }]);
  });

  test("a move down never begins a pull up", () => {
    expect(pullDragged(down, 700, "up")[1]).toEqual([]);
  });
});

describe("a finger pulling down, on the drawer", () => {
  const down = pressedAt(300);

  test("a move up never begins a pull down", () => {
    expect(pullDragged(down, 200, "down")[1]).toEqual([]);
  });

  test("past the slop down it pulls, and a move back up still follows", () => {
    const [pulling, begun] = pullDragged(down, 300 + PULL_SLOP, "down");
    expect(begun).toEqual([
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: PULL_SLOP, canceled: false },
    ]);
    const [, back] = pullDragged(pulling, 290, "down");
    expect(back).toEqual([{ phase: "update", dy: -(PULL_SLOP + 10), canceled: false }]);
  });
});

import { describe, expect, test } from "bun:test";

import * as P from "./drag-phase";

const look = (over: Partial<P.Look> = {}): P.Look => ({
  zoom: 0.5,
  isFloating: () => false,
  isPlaced: () => true,
  targetAt: () => "park",
  ...over,
});

const at = (x: number, y = 0) => ({ x, y });

describe("a press becomes a drag", () => {
  test("only past the threshold, measured on screen", () => {
    const press = P.pressed("overview", "a", at(0));
    // 12 box units at zoom 0.5 is 6 pixels: still a press.
    expect(P.moved(press, at(12), look())).toBe(press);
    expect(P.moved(press, at(16), look())).toMatchObject({ kind: "dragging", key: "a", by: at(16), target: "park" });
    const meta = P.pressed("meta", "a", at(0));
    expect(P.moved(meta, at(8), look())).toMatchObject({ kind: "dragging" });
  });

  test("a press during a drop measures from its own start", () => {
    const dragging = P.moved(P.pressed("overview", "a", at(0)), at(100), look());
    const [dropping] = P.released(dragging, "overview");
    expect(dropping.kind).toBe("dropping");
    const press = P.pressed("overview", "b", at(100));
    expect(P.moved(press, at(101), look())).toBe(press);
  });

  test("a press on no window or an unplaced one never drags", () => {
    const empty = P.pressed("overview", undefined, at(0));
    expect(P.moved(empty, at(100), look())).toBe(empty);
    const unplaced = P.pressed("overview", "a", at(0));
    expect(P.moved(unplaced, at(100), look({ isPlaced: () => false }))).toBe(unplaced);
  });

  test("a float outside the overview drags free, with no target", () => {
    const floats = look({ isFloating: () => true, isPlaced: () => false });
    expect(P.moved(P.pressed("meta", "f", at(0)), at(20), floats)).toMatchObject({ free: true, target: undefined });
    // In the overview a float is a box like any other.
    expect(P.moved(P.pressed("overview", "f", at(0)), at(20), floats).kind).toBe("pressed");
  });
});

describe("a release ends the gesture that pressed", () => {
  const drag = (origin: P.Origin, over?: Partial<P.Look>) =>
    P.moved(P.pressed(origin, "a", at(0)), at(100), look(over));

  test("a drop on a target lands, and only that drop clears", () => {
    const [dropping, effect] = P.released(drag("overview"), "overview");
    expect(effect).toEqual({ kind: "drop", key: "a", target: "park" });
    expect(P.shifted(dropping)).toEqual({ key: "a", by: at(100) });
    expect(P.landed(dropping, dropping)).toBe(P.IDLE);
    const next = P.pressed("overview", "b", at(0));
    expect(P.landed(next, dropping)).toBe(next);
  });

  test("a drag with no target goes back with nothing to run", () => {
    expect(P.released(drag("overview", { targetAt: () => undefined }), "overview")).toEqual([P.IDLE, { kind: "none" }]);
  });

  test("a free float is placed where it is let go", () => {
    const free = drag("meta", { isFloating: () => true });
    expect(P.released(free, "meta")).toEqual([P.IDLE, { kind: "place", key: "a", by: at(100) }]);
  });

  test("a click brings, focuses or leaves by where it pressed", () => {
    expect(P.released(P.pressed("overview", "a", at(0)), "overview")[1]).toEqual({ kind: "bring", key: "a" });
    expect(P.released(P.pressed("overview", undefined, at(0)), "overview")[1]).toEqual({ kind: "leave" });
    expect(P.released(P.pressed("meta", "a", at(0)), "meta")[1]).toEqual({ kind: "focus", key: "a" });
  });

  test("the other handler's release changes nothing", () => {
    const meta = drag("meta");
    expect(P.released(meta, "overview")).toEqual([meta, { kind: "none" }]);
    const sizing = P.sized("f", at(0), { width: 1, height: 1 }, at(0));
    expect(P.released(sizing, "overview")[0]).toBe(sizing);
    expect(P.released(sizing, "meta")).toEqual([P.IDLE, { kind: "none" }]);
  });

  test("a release with nothing held does nothing", () => {
    expect(P.released(P.IDLE, "overview")).toEqual([P.IDLE, { kind: "none" }]);
  });
});

describe("the overview switching", () => {
  test("ends any hold, so a Meta drag never outlives Meta+o", () => {
    expect(P.switched(P.pressed("meta", "a", at(0)))).toBe(P.IDLE);
    expect(P.switched(P.moved(P.pressed("meta", "a", at(0)), at(50), look()))).toBe(P.IDLE);
    expect(P.switched(P.sized("f", at(0), { width: 1, height: 1 }, at(0)))).toBe(P.IDLE);
  });

  test("lets a drop land", () => {
    const [dropping] = P.released(P.moved(P.pressed("overview", "a", at(0)), at(50), look()), "overview");
    expect(P.switched(dropping)).toBe(dropping);
  });

  test("a lost pointer cancels only its own handler's hold", () => {
    const meta = P.pressed("meta", "a", at(0));
    expect(P.cancelled(meta, "overview")).toBe(meta);
    expect(P.cancelled(meta, "meta")).toBe(P.IDLE);
  });
});

import { describe, expect, test } from "bun:test";

import * as L from "./layers";

const layers = (over: Partial<L.Layers> = {}): L.Layers => ({ ...L.initialLayers, restoring: false, ...over });
const open = (pull = 1): L.Sheet => ({ pull, dragging: false });

describe("reports", () => {
  test("a repeat changes nothing", () => {
    const start = L.reported(layers(), { windows: 2, focus: "a" });
    expect(L.reported(start, { windows: 2, focus: "a" })).toBe(start);
  });

  test("with no window left, home shows", () => {
    const start = L.reported(layers(), { windows: 1, focus: undefined });
    expect(L.reported({ ...start, home: false }, { windows: 0, focus: undefined }).home).toBe(true);
  });

  test("home that a launch hid stays hidden when only the focus moves", () => {
    const start = L.reported(layers(), { windows: 0, focus: undefined });
    expect(L.reported({ ...start, home: false }, { windows: 0, focus: "a" }).home).toBe(false);
  });

  test("a new window comes to the front and ends the launch wait", () => {
    const start = L.launched(L.reported(layers({ recents: true, drawer: open() }), { windows: 1, focus: undefined }));
    const after = L.reported(start, { windows: 2, focus: undefined });
    expect(after).toMatchObject({ home: false, recents: false, drawer: { pull: 0 }, waiting: false });
    expect(L.waitedOut({ ...after, home: true }, after.launch).home).toBe(true);
  });

  test("windows a login restores stay behind home", () => {
    const after = L.reported(layers({ restoring: true }), { windows: 3, focus: undefined });
    expect(after.home).toBe(true);
    expect(L.reported(L.restored(after), { windows: 3, focus: undefined }).home).toBe(true);
  });

  test("a closed window shows no app", () => {
    const start = L.reported(layers({ home: false }), { windows: 2, focus: undefined });
    expect(L.reported(start, { windows: 1, focus: undefined }).home).toBe(false);
  });

  test("a focus change hides the keys", () => {
    expect(L.reported(layers({ keys: true }), { windows: undefined, focus: "a" }).keys).toBe(false);
  });
});

describe("launches", () => {
  test("home goes when the wait is out", () => {
    const start = L.ran(layers({ t9: true }));
    expect(start.t9).toBe(false);
    expect(L.waitedOut(start, start.launch).home).toBe(false);
  });

  test("only the latest launch's wait counts", () => {
    const first = L.ranAt(layers());
    const second = L.ranAt(first);
    expect(L.waitedOut(second, first.launch)).toBe(second);
  });
});

describe("Back", () => {
  test("closes the top layer first", () => {
    const all = layers({ shade: open(), drawer: open(), recents: true, t9: true, home: false });
    const [first, one] = L.backed(all, true);
    const [second, two] = L.backed(one, true);
    const [third, three] = L.backed(two, true);
    const [fourth, four] = L.backed(three, true);
    const [fifth, five] = L.backed(four, true);
    const [sixth] = L.backed(five, false);
    expect([first, second, third, fourth, fifth, sixth]).toEqual([
      "shade",
      "drawer",
      "recents",
      "t9",
      "keyboard",
      "app",
    ]);
  });

  test("on home with nothing over it does nothing", () => {
    const start = layers();
    expect(L.backed(start, false)).toEqual(["nothing", start]);
  });
});

describe("sheets", () => {
  test("a finger pulls a sheet and lets it settle", () => {
    const held = L.shadeFollowed(layers(), { phase: "begin", dy: 0, canceled: false }, 400);
    const moved = L.shadeFollowed(held, { phase: "update", dy: 200, canceled: false }, 400);
    expect(moved.shade).toEqual({ pull: 0.5, dragging: true });
    expect(L.shadeFollowed(moved, { phase: "end", dy: 0, canceled: false }, 400).shade).toEqual(open());
    expect(L.shadeFollowed(moved, { phase: "end", dy: 0, canceled: true }, 400).shade).toEqual(open(0));
  });

  test("the drawer pulls up", () => {
    const moved = L.drawerFollowed(layers(), { phase: "update", dy: -1000, canceled: false }, -500);
    expect(moved.drawer.pull).toBe(1);
  });

  test("home closes everything over it", () => {
    expect(L.homed(layers({ shade: open(), drawer: open(), keys: true, recents: true, home: false }))).toEqual(
      layers(),
    );
  });

  test("an action that changes nothing returns the same value", () => {
    const start = layers();
    expect(L.homed(start)).toBe(start);
    expect(L.shadeShut(start)).toBe(start);
  });

  test("a ringing call clears the screen for Phone", () => {
    expect(L.rang(layers({ shade: open(), t9: true }))).toMatchObject({ shade: { pull: 0 }, t9: false, home: false });
  });
});

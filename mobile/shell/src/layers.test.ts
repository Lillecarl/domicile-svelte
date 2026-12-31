import { describe, expect, test } from "bun:test";

import * as L from "./layers";

const layers = (over: Partial<L.Layers> = {}): L.Layers => ({ ...L.initialLayers, restoring: false, ...over });
const open = (pull = 1): L.Sheet => ({ pull, holder: undefined, from: pull });
const begin: L.Swipe = { phase: "begin", dy: 0, canceled: false };
const move = (dy: number): L.Swipe => ({ phase: "update", dy, canceled: false });
const end: L.Swipe = { phase: "end", dy: 0, canceled: false };

describe("reports", () => {
  test("a repeat changes nothing", () => {
    const start = L.reported(layers(), { windows: 2, focus: "a" });
    expect(L.reported(start, { windows: 2, focus: "a" })).toBe(start);
  });

  test("with no window left, home shows", () => {
    const start = L.reported(layers(), { windows: 1, focus: undefined });
    expect(L.reported({ ...start, base: "app" }, { windows: 0, focus: undefined }).base).toBe("home");
  });

  test("home that a launch hid stays hidden when only the focus moves", () => {
    const start = L.reported(layers(), { windows: 0, focus: undefined });
    expect(L.reported({ ...start, base: "app" }, { windows: 0, focus: "a" }).base).toBe("app");
  });

  test("home shows once the shown window closes, while others stay open", () => {
    const start = L.reported(layers({ base: "app" }), { windows: 2, focus: undefined, shown: "a" });
    expect(L.reported(start, { windows: 1, focus: undefined, shown: undefined }).base).toBe("home");
    expect(L.reported(start, { windows: 2, focus: undefined, shown: "b" }).base).toBe("app");
  });

  test("a new window comes to the front and ends the launch wait", () => {
    const start = L.launched(L.reported(layers({ over: "recents", drawer: open() }), { windows: 1, focus: undefined }));
    const after = L.reported(start, { windows: 2, focus: undefined });
    expect(after).toMatchObject({ base: "app", over: "none", drawer: { pull: 0 }, waiting: false });
    expect(L.waitedOut({ ...after, base: "home" }, after.launch).base).toBe("home");
  });

  test("a new window closes the keypad with home", () => {
    const start = L.reported(layers({ over: "t9" }), { windows: 1, focus: undefined });
    expect(L.reported(start, { windows: 2, focus: undefined })).toMatchObject({ base: "app", over: "none" });
  });

  test("windows a login restores stay behind home", () => {
    const after = L.reported(layers({ restoring: true }), { windows: 3, focus: undefined });
    expect(after.base).toBe("home");
    expect(L.reported(L.restored(after), { windows: 3, focus: undefined }).base).toBe("home");
  });

  test("a launch ends the restore", () => {
    expect(L.launched(layers({ restoring: true })).restoring).toBe(false);
  });

  test("a closed window shows no app", () => {
    const start = L.reported(layers({ base: "app" }), { windows: 2, focus: undefined });
    expect(L.reported(start, { windows: 1, focus: undefined }).base).toBe("app");
  });

  test("a focus change hides the keys", () => {
    expect(L.reported(layers({ keys: true }), { windows: undefined, focus: "a" }).keys).toBe(false);
  });
});

describe("launches", () => {
  test("home goes when the wait is out", () => {
    const start = L.ran(layers({ over: "t9" }));
    expect(start.over).toBe("none");
    expect(L.waitedOut(start, start.launch).base).toBe("app");
  });

  test("only the latest launch's wait counts", () => {
    const first = L.ranAt(layers());
    const second = L.ranAt(first);
    expect(L.waitedOut(second, first.launch)).toBe(second);
  });

  test("anything the user does ends the wait", () => {
    const start = L.ran(layers());
    for (const step of [
      L.homed,
      L.recentsToggled,
      L.keypadShown,
      L.drawerShown,
      L.appShown,
      L.extensionsShown,
      L.signInShown,
    ]) {
      const after = step(start);
      expect(L.waitedOut(after, start.launch)).toBe(after);
    }
  });
});

describe("Back", () => {
  test("closes the top layer first", () => {
    const all = layers({ shade: open(), drawer: open(), over: "recents", base: "app" });
    const [first, one] = L.backed(all, true);
    const [second, two] = L.backed(one, true);
    const [third, three] = L.backed(two, true);
    const [fourth, four] = L.backed(three, true);
    const [fifth] = L.backed(four, false);
    expect([first, second, third, fourth, fifth]).toEqual(["shade", "drawer", "recents", "keyboard", "app"]);
  });

  test("closes the keypad, then finds home", () => {
    const [closed, after] = L.backed(layers({ over: "t9" }), false);
    expect(closed).toBe("t9");
    expect(L.backed(after, false)[0]).toBe("nothing");
  });

  test("closes the extensions before the page behind them goes back", () => {
    const [closed, after] = L.backed(layers({ base: "app", over: "extensions" }), false);
    expect(closed).toBe("extensions");
    expect(L.backed(after, false)[0]).toBe("app");
  });

  test("on home with nothing over it does nothing", () => {
    const start = layers();
    expect(L.backed(start, false)).toEqual(["nothing", start]);
  });
});

describe("sheets", () => {
  test("a finger pulls a sheet and lets it settle", () => {
    const held = L.shadeFollowed(layers(), begin, 400, "edge");
    const moved = L.shadeFollowed(held, move(200), 400, "edge");
    expect(moved.shade).toEqual({ pull: 0.5, holder: "edge", from: 0 });
    expect(L.shadeFollowed(moved, end, 400, "edge").shade).toEqual(open());
    expect(L.shadeFollowed(moved, { ...end, canceled: true }, 400, "edge").shade).toEqual(open(0));
  });

  test("a second finger cannot take a held sheet", () => {
    const held = L.shadeFollowed(L.shadeFollowed(layers(), begin, 400, "edge"), move(200), 400, "edge");
    const other = L.shadeFollowed(L.shadeFollowed(held, begin, 400, "touch"), move(-400), 400, "touch");
    expect(other).toBe(held);
    expect(L.shadeFollowed(other, end, 400, "touch")).toBe(held);
  });

  test("an open sheet pushed past the same share of the way settles shut", () => {
    const shown = L.drawerShown(layers());
    const held = L.drawerFollowed(shown, begin, -500, "touch");
    const pushed = L.drawerFollowed(held, move(200), -500, "touch");
    expect(pushed.drawer.pull).toBeCloseTo(0.6);
    expect(L.drawerFollowed(pushed, end, -500, "touch").drawer).toEqual(open(0));
    const nudged = L.drawerFollowed(held, move(100), -500, "touch");
    expect(L.drawerFollowed(nudged, end, -500, "touch").drawer).toEqual(open());
    expect(L.drawerFollowed(pushed, { ...end, canceled: true }, -500, "touch").drawer).toEqual(open());
  });

  test("a fling carries a sheet to the end it flies toward, however short", () => {
    const shown = L.shadeShown(layers());
    const held = L.shadeFollowed(shown, begin, 400, "touch");
    const flicked = L.shadeFollowed(held, move(-40), 400, "touch");
    expect(L.shadeFollowed(flicked, end, 400, "touch").shade).toEqual(open());
    expect(L.shadeFollowed(flicked, { ...end, speed: -1 }, 400, "touch").shade).toEqual(open(0));
    expect(L.shadeFollowed(flicked, { ...end, speed: -1, canceled: true }, 400, "touch").shade).toEqual(open());
    const drawer = L.drawerFollowed(layers(), begin, -500, "touch");
    expect(L.drawerFollowed(drawer, { ...end, speed: -1 }, -500, "touch").drawer).toEqual(open());
  });

  test("the drawer pulls up", () => {
    const held = L.drawerFollowed(layers(), begin, -500, "touch");
    expect(L.drawerFollowed(held, move(-1000), -500, "touch").drawer.pull).toBe(1);
  });

  test("a lock settles a sheet a finger held", () => {
    const held = L.drawerFollowed(L.drawerFollowed(layers(), begin, -500, "edge"), move(-200), -500, "edge");
    expect(L.locked({ ...held, over: "recents" })).toMatchObject({ drawer: open(0), over: "none" });
  });

  test("home closes everything over it", () => {
    expect(L.homed(layers({ shade: open(), drawer: open(), keys: true, over: "extensions", base: "app" }))).toEqual(
      layers(),
    );
  });

  test("an action that changes nothing returns the same value", () => {
    const start = layers();
    expect(L.homed(start)).toBe(start);
    expect(L.shadeShut(start)).toBe(start);
    expect(L.locked(start)).toBe(start);
  });

  test("a ringing call clears the screen for Phone", () => {
    expect(L.rang(layers({ shade: open(), over: "t9" }))).toMatchObject({
      shade: { pull: 0 },
      over: "none",
      base: "app",
    });
  });
});

describe("soundness", () => {
  const steps: ((layers: L.Layers) => L.Layers)[] = [
    L.homed,
    L.recentsToggled,
    L.extensionsShown,
    L.extensionsShut,
    L.signInShown,
    L.signInShut,
    L.appShown,
    L.allClosed,
    L.rang,
    L.keypadShown,
    L.keypadShut,
    L.keysToggled,
    L.shadeShown,
    L.shadeShut,
    L.drawerShown,
    L.drawerShut,
    L.locked,
    L.ran,
    L.ranAt,
    L.restored,
    (l) => L.waitedOut(l, l.launch),
    (l) => L.backed(l, false)[1],
    (l) => L.reported(l, { windows: (l.report.windows ?? 0) + 1, focus: undefined }),
    (l) => L.reported(l, { windows: 0, focus: undefined }),
    (l) => L.shadeFollowed(l, begin, 400, "edge"),
    (l) => L.shadeFollowed(l, move(120), 400, "edge"),
    (l) => L.shadeFollowed(l, end, 400, "edge"),
    (l) => L.drawerFollowed(l, begin, -500, "touch"),
    (l) => L.drawerFollowed(l, move(-700), -500, "touch"),
    (l) => L.drawerFollowed(l, end, -500, "touch"),
  ];

  test("every sequence of steps keeps the layers sound", () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed;
    };
    for (let run = 0; run < 200; run += 1) {
      let at = L.initialLayers;
      for (let step = 0; step < 40; step += 1) {
        at = steps[next() % steps.length]!(at);
        expect(L.problemsOf(at)).toEqual([]);
      }
    }
  });
});

describe("keysOf", () => {
  test("the app has the keys only with nothing of the shell's over it", () => {
    const app = L.appShown(L.initialLayers);
    expect(L.keysOf(app)).toBe("app");
    expect(L.keysOf(L.homed(app))).toBe("shell");
    expect(L.keysOf(L.recentsToggled(app))).toBe("shell");
    expect(L.keysOf(L.extensionsShown(app))).toBe("shell");
    expect(L.keysOf(L.shadeShown(app))).toBe("shell");
    expect(L.keysOf(L.drawerShown(app))).toBe("shell");
    expect(L.keysOf(L.shadeShut(L.shadeShown(app)))).toBe("app");
  });
});

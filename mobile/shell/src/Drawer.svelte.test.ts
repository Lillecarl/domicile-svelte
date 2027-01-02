import { expect, test } from "bun:test";
import { flushSync, mount, unmount } from "svelte";

import Drawer from "./Drawer.svelte";
import * as L from "./layers";
import type { Pull } from "./pull";

const pointer = (type: string, y: number) =>
  new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: 200, clientY: y, bubbles: true });

// The sheet unmounts once its pull reaches 0, in the middle of the drag that
// shut it: the drag must still end, or the drawer stays held and the edge
// can never pull it again (fp4, 2026-12-29, the same with the shade).
test("a drawer pushed shut past its span lets go of the finger", () => {
  const target = document.createElement("div");
  document.body.append(target);
  let layers = L.drawerShown(L.restored(L.initialLayers));
  const props = $state({
    pull: layers.drawer.pull,
    dragging: false,
    apps: [],
    frequent: [],
    unread: {},
    web: () => undefined,
    bottom: 0,
    onrun: () => undefined,
    onclose: () => undefined,
    onswipe: (pull: Pull) => {
      layers = L.drawerFollowed(layers, pull, -500, "touch");
      props.pull = layers.drawer.pull;
      props.dragging = layers.drawer.holder !== undefined;
    },
  });
  const mounted = mount(Drawer, { target, props });
  flushSync();
  const sheet = target.firstElementChild;
  if (!(sheet instanceof HTMLElement)) throw new Error("no drawer sheet");
  sheet.setPointerCapture = () => undefined;
  sheet.dispatchEvent(pointer("pointerdown", 100));
  sheet.dispatchEvent(pointer("pointermove", 400));
  flushSync();
  sheet.dispatchEvent(pointer("pointermove", 800));
  flushSync();
  (sheet.isConnected ? sheet : document.body).dispatchEvent(pointer("pointerup", 800));
  flushSync();
  expect(layers.drawer).toEqual({ pull: 0, holder: undefined, from: 0 });
  unmount(mounted);
  target.remove();
});

const drawer = () => {
  const target = document.createElement("div");
  const props = $state({
    pull: 1,
    dragging: false,
    apps: [],
    frequent: [],
    unread: {},
    web: () => undefined,
    bottom: 0,
    onrun: () => undefined,
    onclose: () => undefined,
    onswipe: () => undefined,
  });
  const mounted = mount(Drawer, { target, props });
  const field = () => target.querySelector("input");
  const type = (text: string) => {
    const input = field();
    if (input === null) throw new Error("no search field");
    input.value = text;
    input.dispatchEvent(new Event("input"));
    flushSync();
  };
  const moveTo = (pull: number) => {
    props.pull = pull;
    flushSync();
  };
  return { field, type, moveTo, end: () => unmount(mounted) };
};

test("a closed and reopened drawer starts from an empty search", () => {
  const { field, type, moveTo, end } = drawer();
  type("fi");
  moveTo(0);
  expect(field()).toBeNull();
  moveTo(1);
  expect(field()?.value).toBe("");
  end();
});

test("a drag that does not close it keeps the search", () => {
  const { field, type, moveTo, end } = drawer();
  type("fi");
  moveTo(0.5);
  moveTo(1);
  expect(field()?.value).toBe("fi");
  end();
});

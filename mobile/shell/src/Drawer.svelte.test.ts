import { expect, test } from "bun:test";
import { flushSync, mount, unmount } from "svelte";

import Drawer from "./Drawer.svelte";

const drawer = () => {
  const target = document.createElement("div");
  const props = $state({
    pull: 1,
    dragging: false,
    apps: [],
    frequent: [],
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

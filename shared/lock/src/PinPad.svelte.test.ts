import { expect, test } from "bun:test";
import { mount, unmount } from "svelte";

import PinPad, { type PadKey } from "./PinPad.svelte";

const pad = () => {
  const target = document.createElement("div");
  document.body.append(target);
  const typed: PadKey[] = [];
  const mounted = mount(PinPad, { target, props: { onkey: (key: PadKey) => void typed.push(key) } });
  const on = (key: string, event: Event) => target.querySelector(`[aria-label="${key}"]`)?.dispatchEvent(event);
  return {
    typed,
    down: (key: string, button = 0) =>
      on(key, new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button })),
    click: (key: string, detail: number) => on(key, new MouseEvent("click", { bubbles: true, detail })),
    close: () => unmount(mounted).then(() => target.remove()),
  };
};

test("keys count as the fingers land, with no click", async () => {
  const { typed, down, close } = pad();
  down("1");
  down("3");
  expect(typed).toEqual(["1", "3"]);
  await close();
});

test("the click after a press does not count again, and a keyboard's does", async () => {
  const { typed, down, click, close } = pad();
  down("5");
  click("5", 1);
  click("Erase", 0);
  expect(typed).toEqual(["5", "erase"]);
  await close();
});

test("a mouse's other buttons type nothing", async () => {
  const { typed, down, close } = pad();
  down("5", 2);
  expect(typed).toEqual([]);
  await close();
});

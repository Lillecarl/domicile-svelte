import { expect, test } from "bun:test";

import { tapOrHold } from "./tap-or-hold";
import { sleep } from "./timers";

const HOLD = 20;

const fire = (target: EventTarget, type: string, fields: Record<string, number> = {}) =>
  target.dispatchEvent(Object.assign(new Event(type), fields));

const button = () => {
  const done: string[] = [];
  const target = new EventTarget();
  const detach = tapOrHold({ tap: () => done.push("tap"), hold: () => done.push("hold"), holdMs: HOLD })(
    target as unknown as HTMLElement,
  );
  return { target, done, detach };
};

test("a quick press is a tap on release", () => {
  const { target, done } = button();
  fire(target, "pointerdown", { button: 0 });
  expect(done).toEqual([]);
  fire(target, "pointerup");
  fire(target, "click", { detail: 1 });
  expect(done).toEqual(["tap"]);
});

test("a long press is a hold, and its release no tap", async () => {
  const { target, done } = button();
  fire(target, "pointerdown", { button: 0 });
  await sleep(HOLD * 3);
  fire(target, "pointerup");
  expect(done).toEqual(["hold"]);
});

test("a press that leaves the button does nothing", async () => {
  const { target, done } = button();
  fire(target, "pointerdown", { button: 0 });
  fire(target, "pointerleave");
  fire(target, "pointerup");
  await sleep(HOLD * 3);
  expect(done).toEqual([]);
});

test("Enter or Space is a tap", () => {
  const { target, done } = button();
  fire(target, "click", { detail: 0 });
  expect(done).toEqual(["tap"]);
});

test("another mouse button does nothing", async () => {
  const { target, done } = button();
  fire(target, "pointerdown", { button: 2 });
  await sleep(HOLD * 3);
  fire(target, "pointerup");
  expect(done).toEqual([]);
});

test("detached, a pending hold never fires", async () => {
  const { target, done, detach } = button();
  fire(target, "pointerdown", { button: 0 });
  if (typeof detach === "function") {
    detach();
  }
  await sleep(HOLD * 3);
  expect(done).toEqual([]);
});

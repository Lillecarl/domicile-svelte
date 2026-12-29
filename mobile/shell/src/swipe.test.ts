import { expect, test } from "bun:test";

import type { Pull } from "./pull";
import { swipe } from "./swipe";

const pointer = (type: string, y: number) =>
  new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: 200, clientY: y, bubbles: true });

test("a pull whose element goes away mid-drag still ends", () => {
  const element = document.createElement("div");
  element.setPointerCapture = () => undefined;
  const pulls: Pull[] = [];
  const detach = swipe("up", (pull) => pulls.push(pull))(element);
  element.dispatchEvent(pointer("pointerdown", 700));
  element.dispatchEvent(pointer("pointermove", 400));
  element.dispatchEvent(pointer("pointermove", 100));
  detach?.();
  expect(pulls.at(-1)?.phase).toBe("end");
});

test("an element taken away with no pull under way ends nothing", () => {
  const element = document.createElement("div");
  const pulls: Pull[] = [];
  const detach = swipe("up", (pull) => pulls.push(pull))(element);
  element.dispatchEvent(pointer("pointerdown", 700));
  detach?.();
  expect(pulls).toEqual([]);
});

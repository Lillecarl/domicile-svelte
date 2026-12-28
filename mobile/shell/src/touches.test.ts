import { describe, expect, test } from "bun:test";
import { deskRect } from "@domicile-svelte/svelte";
import { fingers, untilLifted } from "./touches";

const layer = deskRect({ x: 10, y: 20, width: 400, height: 900 });
const touch = (identifier: number, clientX: number, clientY: number) => ({ identifier, clientX, clientY });

describe("fingers", () => {
  test("each finger down, from the layer's corner", () => {
    expect(fingers([touch(1, 110, 220), touch(2, 15, 25)], layer)).toEqual(
      new Map([
        [1, { x: 100, y: 200 }],
        [2, { x: 5, y: 5 }],
      ]),
    );
  });

  test("a finger whose lift never arrived goes with the next touch", () => {
    // The drawer removed the element finger 1 started on: its touchend went to
    // the detached node and never reached the window.
    const before = fingers([touch(1, 110, 220)], layer);
    expect(before.has(1)).toBe(true);
    expect([...fingers([touch(2, 50, 60)], layer).keys()]).toEqual([2]);
    expect(fingers([], layer).size).toBe(0);
  });
});

describe("untilLifted", () => {
  const touchEvent = (type: string, down: number[]) =>
    Object.assign(new Event(type), { touches: down.map((id) => touch(id, 0, 0)) });

  test("hears the start element's touchend, then lets go once its fingers are up", () => {
    // A detached element still gets its touches' events; the window does not.
    const element = new EventTarget();
    const heard: number[][] = [];
    untilLifted(element, [1, 2], (event) => heard.push(Array.from(event.touches, (t) => t.identifier)));
    element.dispatchEvent(touchEvent("touchend", [2, 3]));
    element.dispatchEvent(touchEvent("touchcancel", [3]));
    element.dispatchEvent(touchEvent("touchend", []));
    expect(heard).toEqual([[2, 3], [3]]);
  });
});

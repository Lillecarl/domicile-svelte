import { describe, expect, test } from "bun:test";
import { deskRect } from "@domicile-svelte/svelte";
import { fingers } from "./touches";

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

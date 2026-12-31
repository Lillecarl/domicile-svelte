import { expect, test } from "bun:test";

import { NO_FRAME_MS, onceDrawn } from "./once-drawn";

const page = () => {
  const frames: (() => void)[] = [];
  const clocks: { ms: number; run: () => void; cancelled: boolean }[] = [];
  let ran = 0;
  onceDrawn(
    {
      after: (ms, run) => {
        const clock = { ms, run, cancelled: false };
        clocks.push(clock);
        return () => {
          clock.cancelled = true;
        };
      },
    },
    () => (ran += 1),
    (callback) => frames.push(callback),
  );
  return { frame: () => frames.shift()?.(), clock: clocks[0], ran: () => ran };
};

test("the first frame is not drawn yet; at the second it is", () => {
  const { frame, clock, ran } = page();
  frame();
  expect(ran()).toBe(0);
  frame();
  expect(ran()).toBe(1);
  expect(clock?.cancelled).toBe(true);
});

test("a page without frames goes on by the clock, and once", () => {
  const { frame, clock, ran } = page();
  expect(clock?.ms).toBe(NO_FRAME_MS);
  clock?.run();
  frame();
  frame();
  expect(ran()).toBe(1);
});

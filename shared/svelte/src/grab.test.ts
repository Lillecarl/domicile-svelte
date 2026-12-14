import { expect, test } from "bun:test";

import { grabGestures } from "./grab";

test("a refused gesture is skipped, and stop gives back only what was grabbed", () => {
  const grabbed = new Set<string>();
  let listening = false;
  const desk = {
    grab: (gesture: string) => {
      if (gesture === "edge:nowhere") throw new Error("no such edge");
      grabbed.add(gesture);
    },
    ungrab: (gesture: string) => {
      if (!grabbed.delete(gesture)) throw new Error(`never grabbed ${gesture}`);
    },
    on: () => {
      listening = true;
      return () => (listening = false);
    },
  } as never;
  const stop = grabGestures(desk, ["edge:top", "edge:nowhere"], () => undefined);
  expect([...grabbed]).toEqual(["edge:top"]);
  expect(listening).toBe(true);
  stop();
  expect(grabbed.size).toBe(0);
  expect(listening).toBe(false);
});

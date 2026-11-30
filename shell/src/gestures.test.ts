import { describe, expect, test } from "bun:test";
import type { Gesture } from "@domicile-desktop/sdk/desktop/gestures";

import { DEFAULT_GESTURES, gestureRunner, grabsOf, parseGestures } from "./gestures";

const phase = (kind: Gesture["kind"], fingers: number, rest: Partial<Gesture> = {}): Gesture => ({
  kind,
  phase: "update",
  fingers,
  dx: 0,
  dy: 0,
  scale: 1,
  rotation: 0,
  canceled: false,
  edge: undefined,
  ...rest,
});

/** The words `lines` run for each gesture, fed begin, one update and end. */
const ran = (lines: readonly string[], ...gestures: Gesture[]): string[] => {
  const heard: string[] = [];
  const feed = gestureRunner(parseGestures(lines).bindings, (words) => heard.push(words.join(" ")));
  for (const gesture of gestures) {
    feed({ ...gesture, phase: "begin" });
    feed(gesture);
    feed({ ...gesture, phase: "end" });
  }
  return heard;
};

describe("parseGestures", () => {
  test("keeps aside a line with no command or a gesture written wrong", () => {
    const { bindings, bad } = parseGestures(["swipe:3:left focus right", "swipe:3:left", "swipe:2 focus", "tap x"]);
    expect(bindings.map(([, words]) => words)).toEqual([["focus", "right"]]);
    expect(bad).toEqual(["swipe:3:left", "swipe:2 focus", "tap x"]);
  });

  test("every default parses", () => {
    expect(parseGestures(DEFAULT_GESTURES).bad).toEqual([]);
  });
});

test("grabs each kind and count or side once", () => {
  expect(grabsOf(parseGestures(DEFAULT_GESTURES).bindings)).toEqual([
    "swipe:3",
    "swipe:4",
    "pinch:4",
    "pinch:3",
    "edge:left",
    "edge:right",
    "edge:bottom",
    "edge:top",
  ]);
});

describe("gestureRunner", () => {
  test("runs the binding the finished gesture fits", () => {
    expect(
      ran(
        DEFAULT_GESTURES,
        phase("swipe", 3, { dx: -200, dy: 10 }),
        phase("swipe", 4, { dy: -200 }),
        phase("pinch", 3, { scale: 1.4 }),
        phase("edge", 1, { edge: "bottom", dy: -100 }),
      ),
    ).toEqual(["focus right", "overview open", "launcher", "overview"]);
  });

  test("a canceled gesture or one nothing fits runs nothing", () => {
    const feed = gestureRunner(parseGestures(DEFAULT_GESTURES).bindings, (words) => {
      throw new Error(`ran ${words.join(" ")}`);
    });
    feed(phase("swipe", 3, { phase: "begin" }));
    feed(phase("swipe", 3, { dx: -200 }));
    feed(phase("swipe", 3, { phase: "end", canceled: true }));
    expect(ran(DEFAULT_GESTURES, phase("pinch", 3, { scale: 0.5 }), phase("swipe", 5, { dx: 100 }))).toEqual([]);
  });

  test("a binding with a count wins over one with none", () => {
    expect(
      ran(["swipe:left a", "swipe:3:left b"], phase("swipe", 3, { dx: -50 }), phase("swipe", 4, { dx: -50 })),
    ).toEqual(["b", "a"]);
  });
});

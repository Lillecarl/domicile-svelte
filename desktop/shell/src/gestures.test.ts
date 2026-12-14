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

describe("following", () => {
  /** What a follower of `lines` hears for each phase of `gestures`, fed in order, at 10 ms apart. */
  const followed = (lines: readonly string[], gestures: Gesture[]) => {
    const heard: string[] = [];
    let ms = 0;
    const feed = gestureRunner(
      parseGestures(lines).bindings,
      (words) => heard.push(`run ${words.join(" ")}`),
      (words) =>
        words[0] === "workspace"
          ? {
              update: (progress) => heard.push(`${words.join(" ")} ${progress.toFixed(2)}`),
              end: (velocity, canceled) => heard.push(`end ${velocity.toFixed(4)}${canceled ? " canceled" : ""}`),
            }
          : undefined,
      () => (ms += 10),
    );
    for (const gesture of gestures) {
      feed(gesture);
    }
    return heard;
  };

  test("a swipe that follows hears each move, and runs nothing", () => {
    expect(
      followed(DEFAULT_GESTURES, [
        phase("swipe", 3, { phase: "begin" }),
        phase("swipe", 3, { dy: -6 }),
        phase("swipe", 3, { dy: -60 }),
        phase("swipe", 3, { dy: -90 }),
        phase("swipe", 3, { phase: "end" }),
      ]),
    ).toEqual(["workspace down 0.22", "workspace down 0.52", "end 0.0300"]);
  });

  test("a follower hears the gesture come back past its start, and a cancel", () => {
    expect(
      followed(DEFAULT_GESTURES, [
        phase("swipe", 3, { phase: "begin" }),
        phase("swipe", 3, { dy: 30 }),
        phase("swipe", 3, { dy: -60 }),
        phase("swipe", 3, { phase: "end", canceled: true }),
      ]),
    ).toEqual(["workspace up 0.10", "workspace up -0.10", "end -0.0200 canceled"]);
  });

  test("a new gesture, or the runner's end, ends a follower left live", () => {
    const heard: string[] = [];
    const feed = gestureRunner(
      parseGestures(DEFAULT_GESTURES).bindings,
      () => undefined,
      () => ({ update: () => undefined, end: (_, canceled) => heard.push(canceled ? "canceled" : "ended") }),
    );
    feed(phase("swipe", 3, { phase: "begin" }));
    feed(phase("swipe", 3, { dy: -60 }));
    feed(phase("swipe", 3, { phase: "begin" }));
    expect(heard).toEqual(["canceled"]);
    feed(phase("swipe", 3, { dy: -60 }));
    feed.cancel();
    feed.cancel();
    expect(heard).toEqual(["canceled", "canceled"]);
  });

  test("a binding with no follower runs when the gesture ends", () => {
    expect(
      followed(DEFAULT_GESTURES, [
        phase("swipe", 3, { phase: "begin" }),
        phase("swipe", 3, { dx: -40 }),
        phase("swipe", 3, { phase: "end" }),
      ]),
    ).toEqual(["run focus right"]);
  });
});

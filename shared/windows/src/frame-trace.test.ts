import { expect, test } from "bun:test";

import { FrameTrace, type TileSample, type Ticks, tileSamples } from "./frame-trace";

const clock = () => {
  let now = 1000;
  const ticks: Ticks = { now: () => now, everyFrame: () => () => {} };
  return { ticks, tick: (ms = 16) => (now += ms) };
};
const tile = (x: number): TileSample => ({
  key: "a",
  rect: [x, 0, 100, 100],
  clip: undefined,
  screen: "main",
  target: [0, 0, 100, 100],
});
const sample = (x: number) => ({
  state: { overview: false },
  screens: { main: [0, 0, 1000, 600] as const },
  tiles: [tile(x)],
});
const lines = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);

test("it records nothing while off", () => {
  const trace = new FrameTrace(clock().ticks);
  trace.frame(sample(0));
  trace.event("act");
  expect(trace.stop().lines).toBe(0);
});

test("each frame is a line, with a line per tile, events and marks between", () => {
  const time = clock();
  const trace = new FrameTrace(time.ticks);
  trace.start("probe");
  trace.mark("press");
  trace.event("act", { action: "move", kind: "not the kind" });
  time.tick();
  trace.frame(sample(5));
  const { text, frames } = trace.stop();
  expect(frames).toBe(1);
  expect(lines(text).map(({ k, f }) => [k, f])).toEqual([
    ["start", 0],
    ["mark", 0],
    ["event", 0],
    ["frame", 1],
    ["tile", 1],
    ["stop", 1],
  ]);
  expect(lines(text)[2]).toMatchObject({ kind: "act", action: "move" });
  expect(lines(text)[4]).toMatchObject({ key: "a", rect: [5, 0, 100, 100], t: 1016 });
});

test("still resolves once the tiles stay put for the frames asked", async () => {
  const time = clock();
  const trace = new FrameTrace(time.ticks);
  trace.start();
  const still = trace.still(2);
  for (const x of [0, 10, 20, 20, 20]) {
    time.tick();
    trace.frame(sample(x));
  }
  expect(await still).toBe(80);
});

test("its own loop records what the sampler gives", () => {
  let frame = () => {};
  let stopped = false;
  const trace = new FrameTrace({
    now: () => 0,
    everyFrame: (each) => {
      frame = each;
      return () => (stopped = true);
    },
  });
  trace.sample(() => sample(1));
  trace.start();
  frame();
  frame();
  expect(trace.stop().frames).toBe(2);
  expect(stopped).toBe(true);
});

test("it stops itself past its time", () => {
  const time = clock();
  const trace = new FrameTrace(time.ticks);
  trace.start("", 1);
  time.tick(1500);
  trace.frame(sample(0));
  expect(trace.on).toBe(false);
  expect(lines(trace.stop().text).at(-1)).toMatchObject({ k: "limit" });
});

test("tileSamples reads each tile, its cut and its target; a tab strip samples on its first tab's screen", () => {
  const cut = { name: "cut", closest: () => null };
  const element = (name: string, cuts: boolean) => ({ name, closest: () => (cuts ? cut : null) });
  const rects: Record<string, { left: number; top: number; width: number; height: number }> = {
    a: { left: 10, top: 20, width: 100, height: 50 },
    "tabs:a": { left: 10, top: 0, width: 100, height: 20 },
    cut: { left: 0, top: 0, width: 1000, height: 600 },
  };
  const samples = tileSamples(
    { a: element("a", true), "tabs:a": element("tabs:a", false), gone: null } as unknown as Record<
      string,
      Element | null
    >,
    {
      rect: (each) => rects[(each as unknown as { name: string }).name] ?? { left: 0, top: 0, width: 0, height: 0 },
      target: (key) => (key === "a" ? { x: 1, y: 2, width: 3, height: 4 } : undefined),
      screen: (key) => (key === "a" ? "main" : undefined),
    },
  );
  expect(samples).toEqual([
    { key: "a", rect: [10, 20, 100, 50], clip: [0, 0, 1000, 600], screen: "main", target: [1, 2, 3, 4] },
    { key: "tabs:a", rect: [10, 0, 100, 20], clip: undefined, screen: "main", target: undefined },
  ]);
});

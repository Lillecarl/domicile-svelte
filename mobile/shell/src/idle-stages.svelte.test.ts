import { Err, Ok } from "@cprussin/option-result";
import { expect, test } from "bun:test";
import { flushSync } from "svelte";

import { dims, idleStages, type StageSeconds } from "./idle-stages.svelte";

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

// Each idleAfter call is one watch; a test pushes its edges.
const clock = () => {
  const watches: { seconds: number; push: (idle: boolean) => void; stopped: boolean }[] = [];
  const session = {
    idleAfter: async (seconds: number) => {
      let push: (idle: boolean) => void = () => undefined;
      const items = new ReadableStream<boolean>({
        start: (controller) => {
          push = (idle) => controller.enqueue(idle);
        },
      });
      const watch = { seconds, push: (idle: boolean) => push(idle), stopped: false };
      watches.push(watch);
      return Ok({ items, stop: () => void (watch.stopped = true) });
    },
  };
  const live = (seconds: number) => watches.find((watch) => watch.seconds === seconds && !watch.stopped);
  return { session: session as never, watches, live };
};

const STAGES: StageSeconds = { dim: 20, off: 30, lockedOff: 10 };

const run = (session: never, initial: StageSeconds = STAGES) => {
  let seconds = $state(initial);
  let locked = $state(false);
  let held = $state(false);
  let offs = 0;
  let stages: ReturnType<typeof idleStages> | undefined;
  const stop = $effect.root(() => {
    stages = idleStages(
      session,
      () => seconds,
      () => locked,
      () => held,
      () => offs++,
    );
  });
  flushSync();
  return {
    get dimmed() {
      return stages?.dimmed;
    },
    get offs() {
      return offs;
    },
    lock: (to: boolean) => {
      locked = to;
      flushSync();
    },
    hold: (to: boolean) => {
      held = to;
      flushSync();
    },
    set: (to: StageSeconds) => {
      seconds = to;
      flushSync();
    },
    stop,
  };
};

test("the dim stage follows its watch's edges", async () => {
  const { session, live } = clock();
  const phone = run(session);
  await settle();
  live(20)?.push(true);
  await settle();
  expect(phone.dimmed).toBe(true);
  live(20)?.push(false);
  await settle();
  expect(phone.dimmed).toBe(false);
  phone.stop();
});

test("the screen-off stage acts on each idle edge, not on input", async () => {
  const { session, live } = clock();
  const phone = run(session);
  await settle();
  live(30)?.push(true);
  live(30)?.push(false);
  live(30)?.push(true);
  await settle();
  expect(phone.offs).toBe(2);
  phone.stop();
});

test("the lock screen waits its own time, and a lock change starts the watch again", async () => {
  const { session, live, watches } = clock();
  const phone = run(session);
  await settle();
  phone.lock(true);
  await settle();
  expect(watches.find((watch) => watch.seconds === 30)?.stopped).toBe(true);
  live(10)?.push(true);
  await settle();
  expect(phone.offs).toBe(1);
  phone.lock(false);
  await settle();
  expect(live(30)).toBeDefined();
  expect(watches.find((watch) => watch.seconds === 10)?.stopped).toBe(true);
  phone.stop();
});

test("a dim at or after screen off, or 0, opens no dim watch", async () => {
  const { session, watches } = clock();
  const phone = run(session, { dim: 30, off: 30, lockedOff: 10 });
  await settle();
  expect(watches.map((watch) => watch.seconds)).toEqual([30]);
  expect(dims({ dim: 0, off: 30, lockedOff: 10 })).toBe(false);
  expect(dims(STAGES)).toBe(true);
  phone.stop();
});

test("a changed dim wait ends the dim until the new watch says", async () => {
  const { session, live } = clock();
  const phone = run(session);
  await settle();
  live(20)?.push(true);
  await settle();
  phone.set({ ...STAGES, dim: 25 });
  await settle();
  expect(phone.dimmed).toBe(false);
  expect(live(25)).toBeDefined();
  phone.stop();
});

test("a watch the desktop refuses leaves the stages quiet", async () => {
  const session = { idleAfter: async () => Err({ kind: "locked" }) } as never;
  const phone = run(session);
  await settle();
  expect(phone.dimmed).toBe(false);
  expect(phone.offs).toBe(0);
  phone.stop();
});

test("a hold stops every stage, and the screen then waits once more before it goes off", async () => {
  const { session, live, watches } = clock();
  const phone = run(session, { dim: 0, off: 30, lockedOff: 0.02 });
  phone.lock(true);
  await settle();
  live(0.02)?.push(true);
  await settle();
  expect(phone.offs).toBe(1);
  phone.hold(true);
  await settle();
  expect(live(0.02)).toBeUndefined();
  const before = watches.length;
  phone.hold(false);
  await settle();
  expect(watches.length).toBe(before);
  await new Promise((resolve) => setTimeout(resolve, 40));
  live(0.02)?.push(true);
  await settle();
  expect(phone.offs).toBe(2);
  phone.stop();
});

test("a hold ends the dim", async () => {
  const { session, live } = clock();
  const phone = run(session);
  await settle();
  live(20)?.push(true);
  await settle();
  expect(phone.dimmed).toBe(true);
  phone.hold(true);
  await settle();
  expect(phone.dimmed).toBe(false);
  phone.stop();
});

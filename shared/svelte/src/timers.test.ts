import { expect, test } from "bun:test";

import { after, coalesce, sleep, Timers } from "./timers";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("after runs once, and a cancel before it stops it", async () => {
  const ran: string[] = [];
  after(1, () => ran.push("kept"));
  const cancel = after(1, () => ran.push("cancelled"));
  cancel();
  await wait(10);
  expect(ran).toEqual(["kept"]);
});

test("ending the owner stops its timers and refuses new ones", async () => {
  const timers = new Timers();
  const ran: string[] = [];
  timers.after(1, () => ran.push("after"));
  timers.every(1, () => ran.push("every"));
  timers.end();
  timers.after(1, () => ran.push("late"));
  await wait(10);
  expect(ran).toEqual([]);
  expect(timers.ended).toBe(true);
});

test("a slot keeps only the timer started last", async () => {
  const timers = new Timers();
  const slot = timers.slot();
  const ran: string[] = [];
  slot.start(1, () => ran.push("first"));
  slot.start(1, () => ran.push("second"));
  expect(slot.pending).toBe(true);
  await wait(10);
  expect(ran).toEqual(["second"]);
  expect(slot.pending).toBe(false);
});

test("a slot's cancel and its owner's end both stop it", async () => {
  const timers = new Timers();
  const slot = timers.slot();
  const ran: string[] = [];
  slot.start(1, () => ran.push("cancelled"));
  slot.cancel();
  expect(slot.pending).toBe(false);
  slot.start(1, () => ran.push("ended"));
  timers.end();
  await wait(10);
  expect(ran).toEqual([]);
});

test("every repeats until cancelled", async () => {
  const timers = new Timers();
  let count = 0;
  // Waits for the second run, not for a time: a loaded builder may run fewer in 15 ms.
  const { promise: twice, resolve } = Promise.withResolvers<void>();
  const cancel = timers.every(1, () => {
    count += 1;
    if (count === 2) {
      resolve();
    }
  });
  await twice;
  cancel();
  const seen = count;
  await wait(10);
  expect(seen).toBeGreaterThan(1);
  expect(count).toBe(seen);
});

test("a sleep ends early when its signal aborts or its owner ends", async () => {
  const aborted = new AbortController();
  const started = performance.now();
  const slept = sleep(10_000, aborted.signal);
  aborted.abort();
  await slept;
  const timers = new Timers();
  const owned = timers.sleep(10_000);
  timers.end();
  await owned;
  expect(performance.now() - started).toBeLessThan(1000);
});

test("finished timers leave nothing behind for the owner to cancel", async () => {
  const timers = new Timers();
  const ran: string[] = [];
  timers.after(1, () => ran.push("ran"));
  await wait(10);
  timers.end();
  expect(ran).toEqual(["ran"]);
});

test("coalesce runs once changes rest", async () => {
  let runs = 0;
  const saving = coalesce(20, 1000, () => (runs += 1));
  saving.poke();
  saving.poke();
  await sleep(40);
  expect(runs).toBe(1);
});

test("coalesce still runs while changes never rest", async () => {
  let runs = 0;
  const saving = coalesce(30, 60, () => (runs += 1));
  // Poked every 5 ms, it never rests 30 ms, so only the 60 ms limit runs it.
  // Until two runs, not for a fixed time: a loaded build host fires timers late.
  const started = Date.now();
  while (runs < 2 && Date.now() - started < 2000) {
    saving.poke();
    await sleep(5);
  }
  saving.cancel();
  expect(runs).toBeGreaterThanOrEqual(2);
});

test("flush runs a pending change now, and nothing without one", () => {
  let runs = 0;
  const saving = coalesce(1000, 1000, () => (runs += 1));
  saving.flush();
  expect(runs).toBe(0);
  saving.poke();
  saving.flush();
  expect(runs).toBe(1);
  saving.flush();
  expect(runs).toBe(1);
});

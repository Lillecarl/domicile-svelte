import { Ok } from "@cprussin/option-result";
import { ListenedKind } from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";

import { rerun, watchService } from "./watch-service";

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test("calls while a run goes fold into one more run", async () => {
  let release = () => undefined as void;
  let runs = 0;
  const ask = rerun(
    () => {
      runs += 1;
      return new Promise<void>((resolve) => (release = resolve));
    },
    () => undefined,
  );
  ask();
  ask();
  ask();
  expect(runs).toBe(1);
  release();
  await settle();
  expect(runs).toBe(2);
  release();
  await settle();
  expect(runs).toBe(2);
});

test("a run that throws does not stop later runs", async () => {
  const failures: unknown[] = [];
  let runs = 0;
  const ask = rerun(
    async () => {
      runs += 1;
      if (runs === 1) throw new Error("once");
    },
    (error) => failures.push(error),
  );
  ask();
  await settle();
  ask();
  await settle();
  expect(runs).toBe(2);
  expect(failures).toHaveLength(1);
});

test("a watch whose stream ends listens again", async () => {
  let matches = 0;
  const dbus = {
    match: async () => {
      matches += 1;
      return Ok({
        stop: () => undefined,
        items: new ReadableStream({
          start: (controller) => {
            controller.enqueue({ kind: ListenedKind.Heard });
            controller.close();
          },
        }),
      });
    },
  };
  const seen: number[] = [];
  let reads = 0;
  const stop = watchService({
    dbus: dbus as never,
    sender: "org.example",
    read: async () => (reads += 1),
    onValue: (value) => seen.push(value),
    tag: "test",
    retryMs: 2,
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  stop();
  expect(matches).toBeGreaterThan(1);
  expect(seen.length).toBeGreaterThan(0);
});

test("a nudge reads again only what waits to, and a signal that says nothing of the value does not", async () => {
  let tell: (member: string) => void = () => undefined;
  const items = new ReadableStream({
    start: (controller) => {
      tell = (member) => controller.enqueue({ kind: ListenedKind.Heard, item: { member } });
    },
  });
  let nudge: () => void = () => undefined;
  let nudging = true;
  let locked = true;
  const seen: boolean[] = [];
  const stop = watchService({
    dbus: { match: async () => Ok({ stop: () => undefined, items }) } as never,
    sender: "org.example",
    relevant: ({ member }) => member === "Changed",
    nudged: (again) => ((nudge = again), () => (nudging = false)),
    read: async () => locked,
    onValue: (value) => seen.push(value),
    again: (value) => (value ? 60_000 : false),
    tag: "test",
    retryMs: 1,
  });
  await settle();
  tell("Strength");
  await settle();
  expect(seen).toEqual([true]);
  tell("Changed");
  await settle();
  expect(seen).toEqual([true, true]);
  locked = false;
  nudge();
  await settle();
  nudge();
  await settle();
  expect(seen).toEqual([true, true, false]);
  stop();
  expect(nudging).toBe(false);
});

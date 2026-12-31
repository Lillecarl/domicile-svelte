import { Ok } from "@cprussin/option-result";
import { expect, test } from "bun:test";

import { fromListening } from "./listen.svelte";

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/** A stream that already holds `held` when it starts, as the idle clock's does for a wait long past. */
const stream = (held: string) => {
  let push: (item: string) => void = () => undefined;
  let stopped = false;
  const items = new ReadableStream<string>({
    start: (controller) => {
      push = (item) => controller.enqueue(item);
      push(held);
    },
  });
  return {
    start: async () => Ok({ items, stop: () => void (stopped = true) }),
    push: (item: string) => push(item),
    get stopped() {
      return stopped;
    },
  };
};

test("a watch tells what it hears until it stops", async () => {
  const from = stream("first");
  const heard: string[] = [];
  const stop = fromListening(from.start as never, "a test")((item) => heard.push(item as string));
  await settle();
  from.push("second");
  await settle();
  stop();
  from.push("late");
  await settle();
  expect(heard).toEqual(["first", "second"]);
  expect(from.stopped).toBe(true);
});

test("a watch that stops before it has started tells nothing", async () => {
  const from = stream("first");
  const heard: string[] = [];
  fromListening(from.start as never, "a test")((item) => heard.push(item as string))();
  await settle();
  expect(heard).toEqual([]);
  expect(from.stopped).toBe(true);
});

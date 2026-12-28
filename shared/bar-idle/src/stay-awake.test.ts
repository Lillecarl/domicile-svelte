import { expect, test } from "bun:test";
import { flip } from "./stay-awake.svelte";

const holds = () => {
  const log: string[] = [];
  const hold = () => {
    log.push("hold");
    return () => log.push("release");
  };
  return { log, hold };
};

test("the first flip holds, the second lets that hold go", () => {
  const { log, hold } = holds();
  const held = flip(undefined, hold);
  expect(held).toBeDefined();
  expect(flip(held, hold)).toBeUndefined();
  expect(log).toEqual(["hold", "release"]);
});

test("flipping on again takes a new hold", () => {
  const { log, hold } = holds();
  flip(flip(flip(undefined, hold), hold), hold);
  expect(log).toEqual(["hold", "release", "hold"]);
});

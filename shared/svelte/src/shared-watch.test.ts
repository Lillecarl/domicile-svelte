import { expect, test } from "bun:test";

import { sharedWatch } from "./shared-watch";

test("listeners share one watch, a late one gets the last value, and the last to leave stops it", () => {
  let started = 0;
  let stopped = 0;
  let tell: (value: number) => void = () => undefined;
  const watch = sharedWatch<number>((on) => {
    started += 1;
    tell = on;
    return () => void (stopped += 1);
  });
  const heard: Record<"a" | "b" | "c", number[]> = { a: [], b: [], c: [] };
  const a = watch((value) => heard.a.push(value));
  tell(1);
  const b = watch((value) => heard.b.push(value));
  tell(2);
  a();
  tell(3);
  expect(heard).toEqual({ a: [1, 2], b: [1, 2, 3], c: [] });
  expect([started, stopped]).toEqual([1, 0]);
  b();
  expect(stopped).toBe(1);
  // A new start does not repeat what the watch before it said.
  const c = watch((value) => heard.c.push(value));
  expect([started, heard.c]).toEqual([2, []]);
  c();
});

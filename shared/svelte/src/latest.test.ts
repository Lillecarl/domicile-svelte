import { expect, test } from "bun:test";

import { Latest } from "./latest";

test("only the newest take is current", () => {
  const latest = new Latest();
  const first = latest.take();
  expect(first()).toBe(true);
  const second = latest.take();
  expect(first()).toBe(false);
  expect(second()).toBe(true);
});

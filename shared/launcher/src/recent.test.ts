import { expect, test } from "bun:test";

import { RECENT_KEPT, ranRecently, readRecent } from "./recent";

test("a run puts its row first, once", () => {
  expect(ranRecently(ranRecently(ranRecently([], "a"), "b"), "a")).toEqual(["a", "b"]);
});

test("the oldest rows go past RECENT_KEPT", () => {
  const full = Array.from({ length: RECENT_KEPT }, (_, at) => `app${at}`);
  const after = ranRecently(full, "new");
  expect(after).toHaveLength(RECENT_KEPT);
  expect(after[0]).toBe("new");
  expect(after).not.toContain(`app${RECENT_KEPT - 1}`);
});

test("what storage holds reads back; anything else starts over", () => {
  expect(readRecent(JSON.stringify(ranRecently(["b"], "a")))).toEqual(["a", "b"]);
  expect(readRecent(null)).toEqual([]);
  expect(readRecent("not json")).toEqual([]);
  expect(readRecent('{"a": 1}')).toEqual([]);
  expect(readRecent('["a", 2, "a", "b"]')).toEqual(["a", "b"]);
});

import { describe, expect, test } from "bun:test";

import { changeOf } from "./change";

describe("changeOf", () => {
  test("the first reading is a baseline", () => {
    expect(changeOf(undefined, true)).toBeUndefined();
  });
  test("a change is announced, false included", () => {
    expect(changeOf(true, false)).toEqual({ value: false });
    expect(changeOf(false, true)).toEqual({ value: true });
  });
  test("no change, or an unknown reading, is quiet", () => {
    expect(changeOf(true, true)).toBeUndefined();
    expect(changeOf(true, undefined)).toBeUndefined();
  });
});

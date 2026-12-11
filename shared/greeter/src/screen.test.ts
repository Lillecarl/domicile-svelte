import { expect, test } from "bun:test";

import { formBoxOf } from "./screen";

test("no displays listed: the whole page", () => {
  expect(formBoxOf(undefined)).toBeUndefined();
  expect(formBoxOf([])).toBeUndefined();
});

test("the leftmost display, whatever order they are listed in", () => {
  expect(
    formBoxOf([
      { x: 2560, y: 0, width: 1920, height: 1080 },
      { x: 0, y: 0, width: 2560, height: 1440 },
    ]),
  ).toEqual({ x: 0, y: 0, width: 2560, height: 1440 });
});

test("page pixels count from the displays' top-left corner", () => {
  expect(
    formBoxOf([
      { x: -1920, y: 360, width: 1920, height: 1080 },
      { x: 0, y: 0, width: 2560, height: 1440 },
    ]),
  ).toEqual({ x: 0, y: 360, width: 1920, height: 1080 });
});

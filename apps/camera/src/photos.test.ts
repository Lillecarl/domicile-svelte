import { expect, test } from "bun:test";

import { nextCamera, photoName } from "./photos";

test("a photo is named by its local time", () => {
  expect(photoName(new Date(2026, 11, 8, 1, 2, 3))).toBe("IMG_20261208_010203.jpg");
});

test("the next camera goes round", () => {
  expect(nextCamera(["a", "b", "c"], "b")).toBe("c");
  expect(nextCamera(["a", "b", "c"], "c")).toBe("a");
});

test("with no camera yet, the first; with none at all, nothing", () => {
  expect(nextCamera(["a", "b"], undefined)).toBe("a");
  expect(nextCamera(["a", "b"], "gone")).toBe("a");
  expect(nextCamera([], undefined)).toBeUndefined();
});

import { expect, test } from "bun:test";

import { keepsMenu, SELECTABLE } from "./touch-selection";

/** An element that matches `matched` selectors, as `closest` finds an ancestor. */
const element = (matches: boolean) => ({
  closest: (selector: string) => (selector === SELECTABLE && matches ? {} : null),
});

test("a field or selectable text keeps the context menu; anything else does not", () => {
  expect(keepsMenu(element(true))).toBe(true);
  expect(keepsMenu(element(false))).toBe(false);
});

test("a target with no closest, such as a text node or the window, does not", () => {
  expect(keepsMenu(null)).toBe(false);
  expect(keepsMenu({})).toBe(false);
  expect(keepsMenu("text")).toBe(false);
});

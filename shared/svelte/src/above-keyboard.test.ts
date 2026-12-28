import { expect, test } from "bun:test";

import { revealed } from "./above-keyboard";

test("a group that fits the window shows whole", () => {
  expect(revealed(120, 400)).toBe("group");
  expect(revealed(400, 400)).toBe("group");
});

test("a group taller than the window, or none, shows only the field", () => {
  expect(revealed(401, 400)).toBe("field");
  expect(revealed(undefined, 400)).toBe("field");
});

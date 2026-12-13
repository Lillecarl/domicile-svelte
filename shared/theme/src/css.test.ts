import { expect, test } from "bun:test";

import { DESK_FONT, fontOf } from "./css";

test("no family named: the desk's own font", () => {
  expect(fontOf("")).toBe(DESK_FONT);
  expect(fontOf("  ")).toBe(DESK_FONT);
});

test("a named family comes first, and the desk's font keeps the icons", () => {
  expect(fontOf('"Inter", sans-serif')).toBe('"Inter", sans-serif, "Hack Nerd Font Propo", monospace');
});

import { expect, test } from "bun:test";

import { pageSchemeOf } from "./schemes";
import { themeOf } from "./tinted8";

test("a page wears a dark scheme, or a light one when asked", () => {
  expect(themeOf(pageSchemeOf(false)).variant).toBe("dark");
  expect(themeOf(pageSchemeOf(true)).variant).toBe("light");
});

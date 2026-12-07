import { expect, test } from "bun:test";

import { firstPage, layoutOf } from "./layouts";

test("a number field opens on the digits", () => {
  expect(firstPage("pin")).toBe("digits");
  expect(firstPage("phone", "letters")).toBe("digits");
});

test("a password field opens on the letters unless the desk asks for digits", () => {
  expect(firstPage("password")).toBe("letters");
  expect(firstPage("password", "digits")).toBe("digits");
});

test("other fields open on the letters, whatever a password takes", () => {
  expect(firstPage("normal", "digits")).toBe("letters");
});

test("a password's digits keep a key back to the letters, and Enter", () => {
  const keys = layoutOf("digits", "password").flat();
  expect(keys).toContainEqual({ kind: "page", to: "letters", label: "ABC" });
  expect(keys.some((key) => key.kind === "tap" && key.key === "Return")).toBe(true);
});

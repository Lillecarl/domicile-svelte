import { expect, test } from "bun:test";

import { firstPage, type Key, layoutOf, pickAt } from "./layouts";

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

const lettersOf = (row: readonly Key[]) => row.flatMap((key) => (key.kind === "text" ? [key.text] : [])).join("");

test("the Swedish letters add å after p, and ö and ä after l", () => {
  const [top = [], middle = []] = layoutOf("letters", "normal", "swedish");
  expect(lettersOf(top)).toBe("qwertyuiopå");
  expect(lettersOf(middle)).toBe("asdfghjklöä");
  expect(lettersOf(layoutOf("letters", "normal")[0] ?? [])).toBe("qwertyuiop");
});

test("a letter shows its corners, and a long press offers them first, then accents", () => {
  const find = (text: string) =>
    layoutOf("letters", "normal", "swedish")
      .flat()
      .find((key) => key.kind === "text" && key.text === text);
  const e = find("e");
  expect(e?.kind === "text" ? [e.corners, e.more?.slice(0, 3)] : undefined).toEqual([
    ["|", "3"],
    ["|", "3", "é"],
  ]);
  const n = find("n");
  expect(n?.kind === "text" ? [n.corners, n.more?.[0]] : undefined).toEqual([["", "±"], "±"]);
  const corners = layoutOf("letters", "normal")
    .flat()
    .flatMap((key) => (key.kind === "text" ? (key.corners ?? []) : []));
  expect(corners).toEqual(expect.arrayContaining(["[", "]", "{", "}", "(", ")", "!", "?"]));
});

test("the symbols pages show no corners", () => {
  expect(
    layoutOf("symbols", "normal")
      .flat()
      .some((key) => key.kind === "text" && key.corners !== undefined),
  ).toBe(false);
});

test("the number pad offers nothing on a long press", () => {
  expect(
    layoutOf("digits", "pin")
      .flat()
      .some((key) => key.kind === "text" && key.more !== undefined),
  ).toBe(false);
});

test("a popup picks the cell under the finger, or the end it slid past", () => {
  const cells = [
    { left: 10, right: 50 },
    { left: 50, right: 90 },
    { left: 90, right: 130 },
  ];
  expect(pickAt(60, cells)).toBe(1);
  expect(pickAt(0, cells)).toBe(0);
  expect(pickAt(500, cells)).toBe(2);
  expect(pickAt(5, [])).toBe(0);
});

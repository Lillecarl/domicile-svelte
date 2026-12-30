import { expect, test } from "bun:test";

import { firstPage, type Key, layoutOf, pickAt, popupPlace } from "./layouts";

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

const textKeys = (language: "english" | "swedish") =>
  layoutOf("letters", "normal", language)
    .flat()
    .flatMap((key) => (key.kind === "text" ? [key] : []));

test("a long press offers the top-right corner first, then the top-left, then accents", () => {
  const e = textKeys("swedish").find((key) => key.text === "e");
  expect([e?.corners, e?.more?.slice(0, 3)]).toEqual([
    ["|", "3"],
    ["3", "|", "é"],
  ]);
});

test("every top-row letter offers its digit first, 1 to 0", () => {
  const [top = []] = layoutOf("letters", "normal", "english");
  expect(top.map((key) => (key.kind === "text" ? key.more?.[0] : undefined)).join("")).toBe("1234567890");
});

test("every character code uses is one long press away, on the English letters too", () => {
  const offered = new Set(textKeys("english").flatMap((key) => key.more ?? []));
  expect([..."{}[]()<>=;:'\"`|\\/~_-+*&^%$#@!?"].filter((each) => !offered.has(each))).toEqual([]);
});

test("each bracket pair sits on neighbouring keys of one row", () => {
  const rows = layoutOf("letters", "normal", "english").map((row) =>
    row.flatMap((key) => (key.kind === "text" ? [key.more ?? []] : [])),
  );
  for (const [open, close] of [
    ["(", ")"],
    ["[", "]"],
    ["{", "}"],
    ["<", ">"],
  ]) {
    const place = (each: string | undefined) =>
      rows.flatMap((row, at) =>
        row.flatMap((more, column) => (more.slice(0, 2).includes(each ?? "") ? [[at, column]] : [])),
      );
    const [[openRow, openColumn] = []] = place(open);
    const [[closeRow, closeColumn] = []] = place(close);
    expect([closeRow, (closeColumn ?? 0) - (openColumn ?? 0)]).toEqual([openRow, 1]);
  }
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
  // Laid out right to left, past the left end is the last cell.
  expect(pickAt(0, cells.toReversed())).toBe(2);
});

test("a popup starts over the key, so the first choice is under the finger", () => {
  // A key centred at 100 in a 400 wide board: cells of 40 from 80 rightward.
  expect(popupPlace(100, 40, 4, 400)).toEqual({ left: 80, reversed: false });
  // Near the right edge: leftward, kept 4 from the edge; the first cell, 356 to 396, still over the key.
  expect(popupPlace(380, 40, 4, 400)).toEqual({ left: 236, reversed: true });
  // Too wide for either side: as near the key as the board allows.
  expect(popupPlace(200, 40, 12, 400)).toEqual({ left: 4, reversed: false });
});

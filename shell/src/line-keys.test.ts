import { expect, test } from "bun:test";

import { lineEdit } from "./line-keys";

const line = "open https://example.com/a-b";

test("Ctrl+U and Ctrl+K delete to the start and to the end", () => {
  expect(lineEdit("Ctrl+u", line, 5, 5)).toEqual({ kind: "delete", from: 0, to: 5 });
  expect(lineEdit("Ctrl+k", line, 5, 5)).toEqual({ kind: "delete", from: 5, to: line.length });
});

test("Ctrl+W deletes back to whitespace, and leaves a selection alone", () => {
  expect(lineEdit("Ctrl+w", line, line.length, line.length)).toEqual({ kind: "delete", from: 5, to: line.length });
  expect(lineEdit("Ctrl+w", "a b  ", 5, 5)).toEqual({ kind: "delete", from: 2, to: 5 });
  expect(lineEdit("Ctrl+w", line, 0, 4)).toBeUndefined();
});

test("the Alt keys stop at punctuation", () => {
  expect(lineEdit("Alt+Backspace", line, line.length, line.length)).toEqual({
    kind: "delete",
    from: line.length - 1,
    to: line.length,
  });
  expect(lineEdit("Alt+d", line, 4, 4)).toEqual({ kind: "delete", from: 4, to: 10 });
  expect(lineEdit("Alt+b", line, 10, 10)).toEqual({ kind: "move", to: 5 });
  expect(lineEdit("Alt+f", line, 0, 0)).toEqual({ kind: "move", to: 4 });
});

test("Ctrl+E goes to the end; other chords are not edits", () => {
  expect(lineEdit("Ctrl+e", line, 0, 0)).toEqual({ kind: "move", to: line.length });
  expect(lineEdit("Ctrl+a", line, 0, 0)).toBeUndefined();
  expect(lineEdit("Ctrl+d", line, 0, 0)).toBeUndefined();
});

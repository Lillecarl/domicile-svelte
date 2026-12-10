import { expect, test } from "bun:test";
import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";

import { type Board, heard, hiddenFor, initialBoard, paged, shiftTapped, typed } from "./board";

const field = (fields: Partial<KeyboardField> = {}): KeyboardField => ({
  enabled: true,
  purpose: "normal",
  hints: [],
  surrounding: undefined,
  ...fields,
});

test("a new editor opens on its own page; a new state of it keeps the page", () => {
  const pin = heard(initialBoard, field({ purpose: "pin" }), "letters");
  expect(pin.page).toBe("digits");
  const symbols = paged(pin, "symbols");
  expect(heard(symbols, field({ purpose: "pin" }), "letters").page).toBe("symbols");
  expect(heard(symbols, field({ purpose: "normal" }), "letters").page).toBe("letters");
});

test("a password field opens on the page asked for", () => {
  expect(heard(initialBoard, field({ purpose: "password" }), "digits").page).toBe("digits");
});

test("a sentence start shifts once; a locked shift stays", () => {
  const start = field({ hints: ["auto_capitalization"], surrounding: { text: "Hi. ", cursor: 4, anchor: 4 } });
  expect(heard(initialBoard, start, "letters").shift).toBe("once");
  const locked: Board = { ...initialBoard, shift: "locked" };
  expect(heard(locked, field(), "letters").shift).toBe("locked");
});

test("a shifted letter types capital and drops a single shift", () => {
  const [commit, after] = typed({ ...initialBoard, shift: "once" }, "a");
  expect(commit).toBe("A");
  expect(after.shift).toBe("off");
  expect(typed({ ...initialBoard, page: "symbols", shift: "once" }, "a")[0]).toBe("a");
});

test("two quick shift presses lock it", () => {
  const once = shiftTapped(initialBoard, 1000);
  expect(once.shift).toBe("once");
  expect(shiftTapped(once, 1200).shift).toBe("locked");
  expect(shiftTapped(once, 2000).shift).toBe("off");
});

test("hiding needs an editor, and the editor going brings the keyboard back", () => {
  expect(hiddenFor(initialBoard, undefined).dismissed).toBe(false);
  const hidden = hiddenFor(heard(initialBoard, field(), "letters"), field());
  expect(hidden.dismissed).toBe(true);
  expect(heard(hidden, field({ enabled: false }), "letters").dismissed).toBe(false);
});

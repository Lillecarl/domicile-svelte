import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";

import { firstPage, type Key, type Page } from "./layouts";
import { afterLetter, cased, type Shift, shiftFor, shiftPressed } from "./typing";

/** The keyboard's state, apart from a key held down. */
export type Board = {
  page: Page;
  shift: Shift;
  /** When shift was last pressed, in ms on the performance clock. */
  lastShift: number;
  /** Hidden by hand until the editor goes. */
  dismissed: boolean;
  /** The open editor's purpose, to tell a new editor from a new state of it. */
  purpose: KeyboardField["purpose"] | undefined;
};

export const initialBoard: Board = {
  page: "letters",
  shift: "off",
  lastShift: Number.NEGATIVE_INFINITY,
  dismissed: false,
  purpose: undefined,
};

/** How soon a second shift press locks it, in ms. */
const LOCK_MS = 400;

/**
 * The editor reported `field`. A new editor opens on its own page; each state
 * of it may ask for a capital, and a shift locked by hand stays.
 */
export const heard = (board: Board, field: KeyboardField | undefined, passwordPage: Page): Board => {
  if (field === undefined) {
    return board;
  }
  if (!field.enabled) {
    return board.dismissed || board.purpose !== undefined ? { ...board, dismissed: false, purpose: undefined } : board;
  }
  return {
    ...board,
    purpose: field.purpose,
    page: board.purpose === field.purpose ? board.page : firstPage(field.purpose, passwordPage),
    shift: shiftFor(field, board.shift),
  };
};

/** Hidden by hand. */
export const dismissed = (board: Board): Board => ({ ...board, dismissed: true });

/**
 * Hidden until the next editor. With no editor open there is nothing to hide:
 * dismissing then would hide the next editor's keyboard too.
 */
export const hiddenFor = (board: Board, field: KeyboardField | undefined): Board =>
  field?.enabled === true ? dismissed(board) : board;

export const shiftTapped = (board: Board, at: number): Board => ({
  ...board,
  shift: shiftPressed(board.shift, at - board.lastShift < LOCK_MS),
  lastShift: at,
});

export const paged = (board: Board, to: Page): Board => ({ ...board, page: to, shift: "off" });

/** A character as a key shows and types it: capital while shifted on the letters. */
export const glyphOf = (board: Board, text: string): string =>
  board.page === "letters" ? cased(text, board.shift) : text;

/** What a text key commits for `text`, and the board after it. */
export const typed = (board: Board, text: string): [commit: string, after: Board] => [
  glyphOf(board, text),
  { ...board, shift: afterLetter(board.shift) },
];

export const labelOf = (board: Board, key: Key): string => {
  switch (key.kind) {
    case "text":
      return key.text === " " ? "space" : glyphOf(board, key.text);
    case "shift":
      return board.shift === "locked" ? "⇪" : "⇧";
    case "tap":
    case "page":
      return key.label;
  }
};

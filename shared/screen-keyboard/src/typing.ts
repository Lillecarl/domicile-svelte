import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";

/** Shift for the next letter, or every letter until pressed again. */
export type Shift = "off" | "once" | "locked";

/** Shift pressed; a second press soon after the first locks it. */
export const shiftPressed = (shift: Shift, quickly: boolean): Shift =>
  shift === "off" ? "once" : shift === "once" && quickly ? "locked" : "off";

export const afterLetter = (shift: Shift): Shift => (shift === "once" ? "off" : shift);

export const cased = (text: string, shift: Shift): string => (shift === "off" ? text : text.toUpperCase());

/**
 * The text a tap key commits in place of a key press, for a field whose input method must see
 * it: Return as a new line. A key press from the compositor is a hardware key to Android, which
 * then leaves touch mode.
 */
export const tappedAsText = (key: string, returnAsNewline: boolean): string | undefined =>
  returnAsNewline && key === "Return" ? "\n" : undefined;

/** Marks that sit against the word before them, with the space after. */
const CLOSING_MARK = /^[.,;:?!]$/u;

/**
 * The edit that types `text` after a picked word's space, or nothing when
 * `text` is typed as it is: a closing mark takes the space's place and puts
 * one after itself, so "hej" picked and then "," gives "hej, ", not "hej ,".
 */
export const markAfterPick = (text: string, before: string): { delete: number; commit: string } | undefined =>
  CLOSING_MARK.test(text) && before.endsWith(" ") ? { delete: 1, commit: `${text} ` } : undefined;

/**
 * How many UTF-8 bytes a word delete removes from the end of `before`: the
 * spaces there and the word before them, or one other character.
 */
export const wordDeletion = (before: string): number =>
  new TextEncoder().encode(/(?:[\p{L}\p{M}\p{N}']+|[^\s\p{L}\p{M}\p{N}'])?\s*$/u.exec(before)?.[0] ?? "").length;

/** The editor's text before its cursor, whose offset counts UTF-8 bytes. */
export const textBefore = (field: KeyboardField): string | undefined => {
  if (field.surrounding === undefined) {
    return undefined;
  }
  const bytes = new TextEncoder().encode(field.surrounding.text);
  return new TextDecoder().decode(bytes.slice(0, field.surrounding.cursor));
};

/**
 * Whether the field wants its next letter capital: it asks for capitals at
 * the start of a sentence, and the cursor is at one.
 */
export const startsSentence = (field: KeyboardField): boolean => {
  if (!field.enabled || !field.hints.includes("auto_capitalization")) {
    return false;
  }
  const before = textBefore(field);
  return before !== undefined && /(^|[.!?]\s+|\n)\s*$/u.test(before);
};

/** Shift as a new state of the field leaves it: a locked shift stays. */
export const shiftFor = (field: KeyboardField, shift: Shift): Shift =>
  shift === "locked" ? shift : startsSentence(field) ? "once" : "off";

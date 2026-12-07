/**
 * Readline's line editing keys for the shell's text fields: what a chord does
 * to a line with the caret or selection from `start` to `end`. Pure.
 *
 * Ctrl+A stays select all, as on the rest of the desktop, and Ctrl+D, Ctrl+F
 * and Ctrl+H stay the browser's bookmark, find and history.
 */

export type LineEdit = { kind: "delete"; from: number; to: number } | { kind: "move"; to: number };

/** Where a word ends going back from `at`: over spaces, then over what `inWord` takes. */
const wordBack = (line: string, at: number, inWord: (char: string) => boolean): number => {
  let index = at;
  while (index > 0 && !inWord(line[index - 1] ?? "")) {
    index -= 1;
  }
  while (index > 0 && inWord(line[index - 1] ?? "")) {
    index -= 1;
  }
  return index;
};

const wordForward = (line: string, at: number, inWord: (char: string) => boolean): number => {
  let index = at;
  while (index < line.length && !inWord(line[index] ?? "")) {
    index += 1;
  }
  while (index < line.length && inWord(line[index] ?? "")) {
    index += 1;
  }
  return index;
};

// Ctrl+W takes back to whitespace, as readline's unix-word-rubout does; the
// Alt keys stop at punctuation too, so a URL loses one part at a time.
const notSpace = (char: string) => !/\s/.test(char);
const alphanumeric = (char: string) => /[\p{L}\p{N}]/u.test(char);

/** The edit `chord` makes, such as "Ctrl+u" or "Alt+b"; `undefined` for a chord that is not one. */
export const lineEdit = (chord: string, line: string, start: number, end: number): LineEdit | undefined => {
  switch (chord) {
    case "Ctrl+u":
      return { kind: "delete", from: 0, to: start };
    case "Ctrl+k":
      return { kind: "delete", from: end, to: line.length };
    case "Ctrl+w":
      return start === end ? { kind: "delete", from: wordBack(line, start, notSpace), to: start } : undefined;
    case "Alt+Backspace":
      return { kind: "delete", from: wordBack(line, start, alphanumeric), to: end };
    case "Alt+d":
      return { kind: "delete", from: start, to: wordForward(line, end, alphanumeric) };
    case "Ctrl+e":
      return { kind: "move", to: line.length };
    case "Alt+b":
      return { kind: "move", to: wordBack(line, start, alphanumeric) };
    case "Alt+f":
      return { kind: "move", to: wordForward(line, end, alphanumeric) };
    default:
      return undefined;
  }
};

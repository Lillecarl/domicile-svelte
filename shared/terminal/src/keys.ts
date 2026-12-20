// What the extra keys row types: the bytes a key sends, and Ctrl and Alt
// held for the next key, as a hardware keyboard sends them.

/** Ctrl and Alt, latched by a tap on the row until the next key. */
export type Held = { readonly ctrl: boolean; readonly alt: boolean };

export const NOTHING_HELD: Held = { ctrl: false, alt: false };

/**
 * `data` as it reads with `held`: Ctrl turns a letter, `@`, `[`, `\`, `]`,
 * `^`, `_` or a space into its control character and `?` into DEL; Alt sends
 * ESC first. Text longer than one character, such as a paste, goes as is.
 */
export const typedWith = (data: string, held: Held): string => {
  if (data.length !== 1) {
    return data;
  }
  const controlled = held.ctrl ? control(data) : data;
  return held.alt ? `\x1b${controlled}` : controlled;
};

const control = (key: string): string => {
  if (key === "?") {
    return "\x7f";
  }
  if (key === " ") {
    return "\x00";
  }
  const code = key.toUpperCase().charCodeAt(0);
  // `@` (0x40) to `_` (0x5f) are the 32 characters Ctrl maps to 0x00-0x1f.
  return code >= 0x40 && code <= 0x5f ? String.fromCharCode(code & 0x1f) : key;
};

export type Arrow = "up" | "down" | "right" | "left";

const ARROW_FINAL: Readonly<Record<Arrow, string>> = { up: "A", down: "B", right: "C", left: "D" };

/**
 * The sequence an arrow sends: `ESC O` in application cursor mode, which
 * full-screen programs such as vim and less turn on, else `ESC [`.
 */
export const arrow = (key: Arrow, applicationCursor: boolean): string =>
  `\x1b${applicationCursor ? "O" : "["}${ARROW_FINAL[key]}`;

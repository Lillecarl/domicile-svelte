/** Why an extension's popup closed. */
export type CloseWhy =
  | { kind: "closed itself" }
  | { kind: "escape" }
  | { kind: "trigger" }
  | { kind: "press"; on: string }
  | { kind: "focus elsewhere" };

/**
 * Whether the popup gives the keyboard back to what had it before it opened.
 * Not after a press or a focus elsewhere: the person put the focus there.
 */
export const givesFocusBack = (why: CloseWhy): boolean => why.kind !== "press" && why.kind !== "focus elsewhere";

/**
 * Hears each move of the keyboard after a popup asked for it, by the window
 * that holds it (`undefined`: the shell). True when a window takes it from the
 * shell, as when the compositor focuses a window that opened. A window that
 * holds it before the shell has it is the one the popup took it from.
 */
export const keyboardLeaves = (): ((focused: string | undefined) => boolean) => {
  let shellHeld = false;
  return (focused) => {
    if (focused === undefined) {
      shellHeld = true;
      return false;
    }
    return shellHeld;
  };
};

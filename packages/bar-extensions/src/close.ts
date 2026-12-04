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

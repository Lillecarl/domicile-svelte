/**
 * How the desktop gives the keyboard where the strip owes it. The decision is
 * here, from facts the layout reads; the layout only runs the step.
 */

import type { Owed } from "./layout";

export type FocusOwed = Exclude<Owed, { kind: "open" }>;

/** Whether a page's frame can take the keyboard now, after the next render, or not at all. */
export type Frame = "now" | "later" | "gone";

export type FocusFacts = {
  overview: boolean;
  /** A window the shell draws itself: asleep, starting or its own. */
  shellDrawn: (key: string) => boolean;
  /** A page's frame, or undefined for a native window. */
  frameOf: (key: string) => Frame | undefined;
};

export type FocusStep =
  /** The overview has the keyboard, and hands it to the window it closes on. */
  | { kind: "overview" }
  /** A page lets go; nothing else moves. */
  | { kind: "release" }
  /** A page lets go and the shell's document takes the keyboard. */
  | { kind: "shell" }
  | { kind: "native"; key: string }
  /** The shell takes the keyboard and gives it to a page's frame. */
  | { kind: "page"; key: string; frame: Frame };

export function focusStep(owed: FocusOwed, facts: FocusFacts): FocusStep {
  if (facts.overview) {
    return { kind: "overview" };
  }
  if (owed.kind === "release" || owed.kind === "shell") {
    return { kind: owed.kind };
  }
  const { key } = owed;
  if (facts.shellDrawn(key)) {
    return { kind: "shell" };
  }
  const frame = facts.frameOf(key);
  return frame === undefined ? { kind: "native", key } : { kind: "page", key, frame };
}

import type { Keyboard } from "@domicile-desktop/sdk/desktop/keyboard";

import { grabs } from "./binding";

/** A chord to grab, and whether it fires under a window's shortcuts inhibitor. */
export type ChordGrab = { readonly chord: string; readonly whileInhibited?: boolean };

type KeyTarget = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/**
 * Grab `chords` until the returned stop is called, and run `pressed` once per
 * press of one of them. Return it from an `$effect`.
 *
 * The shortcut is the one way a grabbed chord acts: the engine also hands the
 * shell page its keydown while the page has the keyboard, and that keydown is
 * swallowed, so no page handler runs the press a second time. A chord the
 * keyboard cannot type is logged and skipped; the others still bind.
 */
export const grabChords = (
  keyboard: Pick<Keyboard, "grab" | "ungrab" | "on">,
  chords: readonly ChordGrab[],
  pressed: (chord: string) => void,
  page: KeyTarget = window,
): (() => void) => {
  const grabbed = chords.filter(({ chord, whileInhibited }) => {
    try {
      keyboard.grab(chord, { whileInhibited: whileInhibited === true });
      return true;
    } catch (error) {
      console.error("[keys] grabbing", chord, error);
      return false;
    }
  });
  const names = grabbed.map(({ chord }) => chord);
  const mine = new Set(names);
  const unlisten = keyboard.on("shortcut", ({ chord }) => {
    if (mine.has(chord)) pressed(chord);
  });
  const swallow = (event: Event) => {
    if ("key" in event && grabs(names, event as KeyboardEvent)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  page.addEventListener("keydown", swallow, { capture: true });
  return () => {
    unlisten();
    page.removeEventListener("keydown", swallow, { capture: true });
    for (const chord of names) keyboard.ungrab(chord);
  };
};

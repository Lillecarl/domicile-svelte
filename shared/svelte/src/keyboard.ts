/**
 * Who has the keyboard among the shell's own surfaces: panels, menus, the
 * launcher, dialogs. A surface claims it while it is mounted, and the claim
 * ends when it unmounts, so no surface can close and keep the keys. The last
 * claim holds them; when it ends, the claim under it takes them back, and with
 * none left the windows do. Keys a window took on its own stay there.
 *
 * Use the attachment on the element that takes the keys:
 *
 *     const keyboard = useKeyboard();
 *     <div tabindex="-1" {@attach keyboard.take}>
 */
import { untrack } from "svelte";

import { optionalContext } from "./context";

/** How the keys move between the shell's page and the windows. */
export type KeyboardHome = {
  /** Bring the keyboard to the shell's page, from whichever window has it. */
  readonly toShell: () => void;
  /** Give the keyboard to the windows: no surface claims it. */
  readonly toWindows: () => void;
  /** Whether a window took the keys on its own, as with a press on it: then a release moves none. */
  readonly elsewhere: () => boolean;
};

/**
 * The home of a shell over domicile's windows: `toWindows` says which window
 * gets the keys back. A native window holding them, or a page's <webview> in
 * this document, took them on its own.
 */
export const windowsHome = (
  windows: { readonly focused: string | undefined; focusShell: () => void },
  toWindows: () => void,
): KeyboardHome => ({
  toShell: () => windows.focusShell(),
  toWindows,
  elsewhere: () => windows.focused !== undefined || document.activeElement?.localName === "webview",
});

type Claim = { readonly focus: () => void };

export class Keyboard {
  readonly #home: KeyboardHome;
  readonly #claims: Claim[] = [];

  constructor(home: KeyboardHome) {
    this.#home = home;
  }

  /**
   * Hold the keys, focused by `focus`, until the answer is called; a second
   * call does nothing. `moveKeys` false ends the claim and leaves the keys
   * where they are, as after a press the person aimed somewhere.
   */
  claim(focus: () => void): (moveKeys?: boolean) => void {
    const claim: Claim = { focus };
    this.#claims.push(claim);
    untrack(() => {
      this.#home.toShell();
      focus();
    });
    return (moveKeys = true) => this.#release(claim, moveKeys);
  }

  /** An attachment: the element holds the keys while it is in the document, focused by `focus`. */
  readonly focusing =
    (focus: (element: HTMLElement) => void) =>
    (element: HTMLElement): (() => void) =>
      this.claim(() => focus(element));

  /** An attachment: the element holds the keys, and has them, while it is in the document. */
  readonly take = this.focusing((element) => element.focus());

  /**
   * Give the keys to an element of a window the shell draws, such as a page's
   * find bar. No claim: the window holds them, and they leave with its focus.
   */
  inWindow(focus: () => void): void {
    untrack(() => {
      this.#home.toShell();
      focus();
    });
  }

  /** Whether a surface holds the keys. */
  get claimed(): boolean {
    return this.#claims.length > 0;
  }

  #release(claim: Claim, moveKeys: boolean): void {
    const at = this.#claims.indexOf(claim);
    if (at === -1) {
      return;
    }
    const wasLast = at === this.#claims.length - 1;
    this.#claims.splice(at, 1);
    if (!wasLast || !moveKeys) {
      return;
    }
    const under = this.#claims.at(-1);
    // A release from an attachment runs in a Svelte teardown, which reads
    // state from before the change that unmounted it: a layout acting there
    // gives the keys to the window that had them before, not the one just
    // focused. Later, and only if no claim came meanwhile.
    queueMicrotask(() => {
      if (this.#claims.at(-1) !== under || this.#home.elsewhere()) {
        return;
      }
      if (under === undefined) {
        this.#home.toWindows();
      } else {
        this.#home.toShell();
        under.focus();
      }
    });
  }
}

const context = optionalContext<Keyboard>();

/** Give the surfaces under this component one keyboard to claim. */
export const provideKeyboard = (home: KeyboardHome): Keyboard => context.provide(new Keyboard(home));

/** The keyboard a shell provided; a component outside one is a bug. */
export const useKeyboard = (): Keyboard => {
  const keyboard = context.use();
  if (keyboard === undefined) {
    throw new Error("useKeyboard outside a shell that provides one");
  }
  return keyboard;
};

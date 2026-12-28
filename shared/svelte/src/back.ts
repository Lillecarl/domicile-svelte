import { getContext, setContext } from "svelte";
import type { Attachment } from "svelte/attachments";

/** Steps the window back one place; false when it has nowhere to go back to. */
export type GoBack = () => boolean;

/**
 * A phone's Back button. The focused window says how it goes back: a page
 * through its history, the file browser to the folder before. A window with
 * none says nothing, and the shell decides.
 *
 * A popup over the windows, such as a bar item's panel or a dialog, covers
 * them while it is open: Back closes the newest cover first, one per press.
 */
export class Back {
  #current: GoBack | undefined;
  readonly #covers: (() => void)[] = [];

  /** Go back with `goBack` until the answer is called. */
  take(goBack: GoBack): () => void {
    this.#current = goBack;
    return () => {
      if (this.#current === goBack) {
        this.#current = undefined;
      }
    };
  }

  /** Whether a window goes back: undefined when none took Back. */
  go(): boolean | undefined {
    return this.#current?.();
  }

  /** Back calls `close` before anything opened earlier, until the answer is called. */
  cover(close: () => void): () => void {
    const own = () => close();
    this.#covers.push(own);
    return () => {
      const at = this.#covers.lastIndexOf(own);
      if (at !== -1) {
        this.#covers.splice(at, 1);
      }
    };
  }

  /** A cover for as long as the element is mounted. */
  covering(close: () => void): Attachment {
    return () => this.cover(close);
  }

  /** How many covers are open. */
  get covers(): number {
    return this.#covers.length;
  }

  /** Close the newest cover; false when nothing covers the windows. */
  uncover(): boolean {
    const close = this.#covers.pop();
    close?.();
    return close !== undefined;
  }
}

const key = Symbol("back");

/** Give the windows under this component a Back button to answer. */
export const provideBack = (): Back => setContext(key, new Back());

/** The Back button a shell gave, if it gave one. */
export const useBack = (): Back | undefined => getContext<Back | undefined>(key);

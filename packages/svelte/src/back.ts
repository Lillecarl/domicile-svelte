import { getContext, setContext } from "svelte";

/** Steps the window back one place; false when it has nowhere to go back to. */
export type GoBack = () => boolean;

/**
 * A phone's Back button. The focused window says how it goes back: a page
 * through its history, the file browser to the folder before. A window with
 * none says nothing, and the shell decides.
 */
export class Back {
  #current: GoBack | undefined;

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
}

const key = Symbol("back");

/** Give the windows under this component a Back button to answer. */
export const provideBack = (): Back => setContext(key, new Back());

/** The Back button a shell gave, if it gave one. */
export const useBack = (): Back | undefined => getContext<Back | undefined>(key);

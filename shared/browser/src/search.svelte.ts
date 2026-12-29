import { optionalContext } from "@domicile-svelte/svelte";

import { DEFAULT_SEARCH } from "./address";

/** The search engine words typed in an address bar go to. */
export class Search {
  /** Its address, with `%s` where the words go. */
  engine = $state(DEFAULT_SEARCH);
  /**
   * Where to ask for suggestions as words are typed, with `%s` where they go;
   * empty for none. Every keystroke goes there, so it is off by default.
   */
  suggestions = $state("");
}

const context = optionalContext<Search>();

/** Give the windows under this component a search engine to set. */
export const provideSearch = (): Search => context.provide(new Search());

/** The search engine a shell gave, or the default. */
export const useSearch = (): Search => context.use() ?? new Search();

import { getContext, setContext } from "svelte";

import { DEFAULT_SEARCH } from "./address";

/** The search engine words typed in an address bar go to. */
export class Search {
  /** Its address, with `%s` where the words go. */
  engine = $state(DEFAULT_SEARCH);
}

const key = Symbol("search");

/** Give the windows under this component a search engine to set. */
export const provideSearch = (): Search => setContext(key, new Search());

/** The search engine a shell gave, or the default. */
export const useSearch = (): Search => getContext<Search | undefined>(key) ?? new Search();

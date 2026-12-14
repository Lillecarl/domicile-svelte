import type { Files } from "@domicile-desktop/sdk/desktop/files";
import type { Session } from "@domicile-desktop/sdk/desktop/session";
import { getContext, setContext } from "svelte";

import { type Bookmarks as List, merged, parsed, serialized, toggled } from "./bookmarks";
import { readState, stateWriter } from "./session-file";
import { failed } from "@domicile-svelte/svelte";

const FILE = "bookmarks.json";

/** The bookmarks, kept in ~/.local/state/domicile-svelte/bookmarks.json. */
export class Bookmarks {
  list = $state.raw<List>([]);
  #save: (text: string) => void;
  #loaded = false;

  constructor(files: Pick<Files, "createDir" | "readText" | "write">, lock: Pick<Session, "locked" | "on">) {
    const fail = failed("[bookmarks]");
    this.#save = stateWriter(files, lock, FILE, fail);
    readState(files, lock, FILE)
      .then((text) => {
        const recent = this.list;
        this.list = merged(text === null ? [] : parsed(text), recent);
        this.#loaded = true;
        if (recent.length > 0) {
          this.#save(serialized(this.list));
        }
      })
      .catch(fail);
  }

  /** Add `url`, or remove it if it is bookmarked. */
  toggle(url: string, title: string) {
    this.list = toggled(this.list, url, title, Date.now());
    // Before it loads, a write would replace the saved bookmarks.
    if (this.#loaded) {
      this.#save(serialized(this.list));
    }
  }
}

const key = Symbol("bookmarks");

export const provideBookmarks = (bookmarks: Bookmarks): Bookmarks => setContext(key, bookmarks);

/** The bookmarks a shell gave, if any. */
export const useBookmarks = (): Bookmarks | undefined => getContext<Bookmarks | undefined>(key);

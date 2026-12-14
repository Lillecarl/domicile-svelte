import type { Files } from "@domicile-desktop/sdk/desktop/files";
import type { Session } from "@domicile-desktop/sdk/desktop/session";
import type { Slot, Timers } from "@domicile-svelte/svelte";
import { getContext, setContext } from "svelte";

import { readState, stateWriter } from "./session-file";
import { clearedSince, forgotten, merged, parsed, recorded, serialized, type Visits } from "./visits";
import { failed } from "@domicile-svelte/svelte";

const FILE = "history.json";
// Visits come in bursts as pages load and redirect; one write after them.
const SAVE_MS = 1000;

/** The browsing history, kept in ~/.local/state/domicile-svelte/history.json. */
export class BrowsingHistory {
  visits = $state.raw<Visits>([]);
  #save: (text: string) => void;
  readonly #saving: Slot;
  #loaded = false;

  constructor(
    files: Pick<Files, "createDir" | "readText" | "write">,
    lock: Pick<Session, "locked" | "on">,
    timers: Timers,
  ) {
    this.#saving = timers.slot();
    const fail = failed("[history]");
    this.#save = stateWriter(files, lock, FILE, fail);
    readState(files, lock, FILE)
      .then((text) => {
        // What was recorded while it loaded goes on top of what was saved.
        const recent = this.visits;
        this.visits = merged(text === null ? [] : parsed(text), recent);
        this.#loaded = true;
        if (recent.length > 0) {
          this.#saveSoon();
        }
      })
      .catch(fail);
  }

  /** `url` seen in a window; `counted` when the window went there, not only retitled it. */
  record(url: string, title: string, counted: boolean) {
    const now = recorded(this.visits, url, title, Date.now(), counted);
    if (now !== this.visits) {
      this.visits = now;
      this.#saveSoon();
    }
  }

  forget(url: string) {
    this.visits = forgotten(this.visits, url);
    this.#saveSoon();
  }

  /** Forget every address last visited at `since` or later. */
  clear(since: number) {
    this.visits = clearedSince(this.visits, since);
    this.#saveSoon();
  }

  #saveSoon() {
    // Before it loads, a write would replace the saved history.
    if (!this.#loaded) {
      return;
    }
    this.#saving.start(SAVE_MS, () => this.#save(serialized(this.visits)));
  }
}

const key = Symbol("history");

export const provideHistory = (history: BrowsingHistory): BrowsingHistory => setContext(key, history);

/** The history a shell gave, if any. */
export const useHistory = (): BrowsingHistory | undefined => getContext<BrowsingHistory | undefined>(key);

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { after, describe } from "@domicile-svelte/svelte";
import { mdHistory, mdMagnify, mdStar, mdTab, mdWeb } from "@domicile-svelte/theme/glyphs";

import { addressOf } from "./address";
import { type Bookmarks, isBookmarked, matching as bookmarkedMatching } from "./bookmarks";
import { suggestionsOf, suggestionsUrl } from "./suggestions";
import { samePage, shownUrl, suggested, type Visits } from "./visits";

/** A line in the list under the address bar. */
export type Row = {
  url: string;
  label: string;
  detail: string;
  icon: string;
  visit: boolean;
  tab?: string | undefined;
  /** Open in a new private window, as `!p` asks. */
  privately?: boolean;
};

export type SuggestionsHost = {
  /** Whether the list is shown. */
  open: () => boolean;
  /** The address line, with the host the bar completed it to. */
  typed: () => string;
  /** The address line as typed. */
  literal: () => string;
  isPrivate: () => boolean;
  profile: () => string | undefined;
  /** The search engine, and where to ask it for suggestions; `""` asks nowhere. */
  engine: () => string;
  template: () => string;
  visits: () => Visits;
  bookmarks: () => Bookmarks;
  /** The tab already showing `url`, if any. */
  tabOf: (url: string) => string | undefined;
};

const SUGGEST_MS = 150;

/**
 * What the address bar suggests: what the line opens or searches, the search
 * engine's suggestions, bookmarks and visits. A private window suggests
 * nothing but the line itself. Construct while a component starts: it asks
 * the engine with an effect.
 */
export class AddressSuggestions {
  // What the search engine suggested, and for which words; a late answer for
  // other words is dropped.
  #offered = $state.raw<{ words: string; list: readonly string[] }>({ words: "", list: [] });
  readonly rows: Row[];

  constructor(host: SuggestionsHost, browser: Domicile["browser"]) {
    this.rows = $derived(this.#rowsOf(host));
    $effect(() => {
      const action = host.open() ? addressOf(host.literal(), host.engine()) : undefined;
      const template = host.template();
      if (action?.kind !== "search" || action.private === true || template === "" || host.isPrivate()) {
        return;
      }
      const words = action.words;
      const profile = host.profile();
      let current = true;
      const cancel = after(SUGGEST_MS, () => {
        browser
          .fetch(suggestionsUrl(template, words), profile === undefined ? {} : { profile })
          .then(({ status, body }) => {
            if (current && status === 200) {
              this.#offered = { words, list: suggestionsOf(body, words) };
            }
          })
          .catch((error: unknown) => console.warn("[suggestions]", describe(error)));
      });
      return () => {
        current = false;
        cancel();
      };
    });
  }

  #rowsOf(host: SuggestionsHost): Row[] {
    const action = host.open() ? addressOf(host.typed(), host.engine()) : undefined;
    if (action === undefined) {
      return [];
    }
    const privately = action.private === true && !host.isPrivate();
    const where = privately ? " in a private window" : "";
    const first: Row =
      action.kind === "search"
        ? { url: action.url, label: action.words, detail: `Search${where}`, icon: mdMagnify, visit: false, privately }
        : {
            url: action.url,
            label: shownUrl(action.url),
            detail: `Open${where}`,
            icon: mdWeb,
            visit: false,
            privately,
          };
    const rowOf = (page: { url: string; title: string }, icon: string, visit: boolean): Row => {
      const tab = host.tabOf(page.url);
      return {
        url: page.url,
        label: page.title === "" ? shownUrl(page.url) : page.title,
        detail: tab === undefined ? shownUrl(page.url) : "Switch to tab",
        icon: tab === undefined ? icon : mdTab,
        visit,
        tab,
      };
    };
    if (host.isPrivate()) {
      return [first];
    }
    const asked = action.kind === "search" ? action.words : "";
    const engine = this.#offered.words === asked ? this.#offered.list : [];
    const searches = engine.flatMap((words): Row[] => {
      const to = addressOf(words, host.engine());
      return to === undefined ? [] : [{ url: to.url, label: words, detail: "Search", icon: mdMagnify, visit: false }];
    });
    const bookmarks = host.bookmarks();
    const literal = host.literal();
    const marks = bookmarkedMatching(bookmarks, literal)
      .filter((bookmark) => !samePage(bookmark.url, action.url))
      .map((bookmark) => rowOf(bookmark, mdStar, false));
    const visits = suggested(host.visits(), literal, Date.now())
      .filter((visit) => !samePage(visit.url, action.url) && !isBookmarked(bookmarks, visit.url))
      .map((visit) => rowOf(visit, mdHistory, true));
    return [first, ...searches, ...marks, ...visits];
  }
}

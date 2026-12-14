/**
 * What typed text names: an address to load, or words to search for.
 * `private` when the text was tagged `!p`, to open in a private window.
 */
export type Address = ({ kind: "url"; url: string } | { kind: "search"; url: string; words: string }) & {
  private?: true;
};

/** The tag that opens what the rest of the line names in a private window. */
const PRIVATE_TAG = "!p";

// `!gh owner` or `!gh owner/repo` opens that page. Other bang tags are left to
// the search engine: Kagi and DuckDuckGo know thousands of them.
const GITHUB_TAG = "!gh";
const GITHUB_NAME = /^[\w.-]+(?:\/[\w.-]+)?$/;

/** A search engine's address, with `%s` where the words go. */
export const DEFAULT_SEARCH = "https://kagi.com/search?q=%s";

/**
 * Read `text` as an address bar does: a URL with a scheme as typed, a dotted
 * word as https, anything else a search with `search`. `undefined` for blank
 * text. A `!p` word anywhere asks for a private window, and `!gh` with one
 * name opens it on GitHub.
 */
export const addressOf = (text: string, search: string): Address | undefined => {
  const trimmed = text.trim();
  if (trimmed === "") {
    return undefined;
  }
  const words = trimmed.split(/\s+/);
  if (words.includes(PRIVATE_TAG)) {
    const rest = addressOf(words.filter((word) => word !== PRIVATE_TAG).join(" "), search);
    return rest === undefined ? undefined : { ...rest, private: true };
  }
  const name = words.length === 2 && words.includes(GITHUB_TAG) ? words.find((word) => word !== GITHUB_TAG) : undefined;
  if (name !== undefined && GITHUB_NAME.test(name)) {
    return { kind: "url", url: `https://github.com/${name}` };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return { kind: "url", url: trimmed };
  }
  if (/^[^\s]+\.[^\s]+$/.test(trimmed)) {
    return { kind: "url", url: `https://${trimmed}` };
  }
  return { kind: "search", url: searchUrl(trimmed, search), words: trimmed };
};

/**
 * A search for `words` with `search`, which has `%s` where they go. One with
 * no `%s` gets them at its end, as a bare `https://example.com/?q=` wants.
 */
export const searchUrl = (words: string, search: string): string => {
  const encoded = encodeURIComponent(words);
  return search.includes("%s") ? search.replaceAll("%s", encoded) : `${search}${encoded}`;
};

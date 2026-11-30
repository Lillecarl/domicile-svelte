/** What typed text names: an address to load, or words to search for. */
export type Address = { kind: "url"; url: string } | { kind: "search"; url: string; words: string };

/** A search engine's address, with `%s` where the words go. */
export const DEFAULT_SEARCH = "https://kagi.com/search?q=%s";

/**
 * Read `text` as an address bar does: a URL with a scheme as typed, a dotted
 * word as https, anything else a search with `search`. `undefined` for blank
 * text.
 */
export const addressOf = (text: string, search: string): Address | undefined => {
  const trimmed = text.trim();
  if (trimmed === "") {
    return undefined;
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

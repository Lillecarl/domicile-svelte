/**
 * Search suggestions in the OpenSearch format both Kagi
 * (`https://kagi.com/api/autosuggest?q=%s`) and DuckDuckGo
 * (`https://duckduckgo.com/ac/?q=%s&type=list`) answer: `["words", ["a", "b"]]`.
 */

/** The address to ask `template`, with `%s` where the words go, for `words`. */
export const suggestionsUrl = (template: string, words: string): string =>
  template.replace("%s", encodeURIComponent(words.trim()));

/** The suggestions in an answer for `words`, without `words` itself; none for anything else. */
export const suggestionsOf = (body: string, words: string, most = 4): string[] => {
  try {
    const answer: unknown = JSON.parse(body);
    if (!Array.isArray(answer) || !Array.isArray(answer[1])) {
      return [];
    }
    const typed = words.trim().toLowerCase();
    return (answer[1] as unknown[])
      .filter((each): each is string => typeof each === "string" && each.trim().toLowerCase() !== typed)
      .slice(0, most);
  } catch {
    return [];
  }
};

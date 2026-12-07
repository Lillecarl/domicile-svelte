/** How many times each app was launched, by its item key. */
export type Launches = Readonly<Record<string, number>>;

/** The counts kept in localStorage; anything unreadable starts over. */
export const readLaunches = (text: string | null): Launches => {
  if (text === null) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0),
    );
  } catch {
    return {};
  }
};

export const launched = (launches: Launches, key: string): Launches => ({
  ...launches,
  [key]: (launches[key] ?? 0) + 1,
});

/**
 * The `count` most launched of `items`. Ties, and apps never launched, go in
 * the order of `first`, then in their own order, so a new phone's dock is
 * `first` and fills itself from use.
 */
export const mostUsed = <T extends { readonly key: string }>(
  items: readonly T[],
  launches: Launches,
  count: number,
  first: readonly string[] = [],
): T[] => {
  const rank = (key: string) => {
    const at = first.indexOf(key);
    return at === -1 ? first.length : at;
  };
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (one, other) =>
        (launches[other.item.key] ?? 0) - (launches[one.item.key] ?? 0) ||
        rank(one.item.key) - rank(other.item.key) ||
        one.index - other.index,
    )
    .slice(0, count)
    .map(({ item }) => item);
};

/** The page a new browser window opens on: the search engine's front page. */
export const browserHome = (engine: string): string => {
  try {
    return new URL(engine.replace("%s", "")).origin;
  } catch {
    return "about:blank";
  }
};

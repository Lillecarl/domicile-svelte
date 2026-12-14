import type { Item, Source } from "./item";

/** How many times each row was run, by its key. */
export type Uses = Readonly<Record<string, number>>;

/** The counts as kept in storage; anything unreadable starts over. */
export const readUses = (text: string | null): Uses => {
  try {
    const parsed: unknown = JSON.parse(text ?? "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0),
    );
  } catch {
    // Text that is no JSON is a count that starts over, not a fault.
    return {};
  }
};

/** `uses` with one more for `key`. */
export const used = (uses: Uses, key: string): Uses => ({ ...uses, [key]: (uses[key] ?? 0) + 1 });

/**
 * `items` with the most used first. Equal counts, and items never used, go in
 * the order of `first`, then in their own order: a new phone's dock is
 * `first` and fills itself from use.
 */
export const byUse = <T extends { readonly key: string }>(
  items: readonly T[],
  uses: Uses,
  first: readonly string[] = [],
): T[] => {
  const place = (key: string) => {
    const at = first.indexOf(key);
    return at === -1 ? first.length : at;
  };
  return items
    .map((item, index) => ({ item, index, count: uses[item.key] ?? 0, place: place(item.key) }))
    .sort((a, b) => b.count - a.count || a.place - b.place || a.index - b.index)
    .map(({ item }) => item);
};

/**
 * `source` with its rows in order of use. Each run adds one to the row's
 * count, which `store` keeps.
 */
export const rankedByUse = <S extends Source>(
  source: S,
  store: { read: () => Uses; write: (uses: Uses) => void },
): S => ({
  ...source,
  search: (query: string) =>
    byUse(source.search(query), store.read()).map((item): Item => ({
      ...item,
      run: () => {
        store.write(used(store.read(), item.key));
        return item.run();
      },
    })),
});

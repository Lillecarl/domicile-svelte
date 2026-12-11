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
    return {};
  }
};

/** `items` with the most used first; equal counts keep their order. */
export const byUse = <T extends { readonly key: string }>(items: readonly T[], uses: Uses): T[] =>
  items
    .map((item, index) => ({ item, index, count: uses[item.key] ?? 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .map(({ item }) => item);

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
        const uses = store.read();
        store.write({ ...uses, [item.key]: (uses[item.key] ?? 0) + 1 });
        return item.run();
      },
    })),
});

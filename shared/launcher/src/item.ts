/** One row of the launcher. */
export type Item = {
  /** Unique across every source the launcher shows. */
  key: string;
  label: string;
  detail?: string;
  /** An image URL; the row keeps the space empty without one. */
  icon?: string | undefined;
  /** It shows a private window's title or address, which agents never see. */
  private?: boolean;
  run: () => void | Promise<void>;
  /** Shown while it is the chosen row, such as a colour scheme painting the desk. */
  preview?: () => void;
  /** Other ways to run it, which Shift+Enter lists, such as the apps that open a file. */
  alternatives?: { title: string; items: () => Promise<Item[]> };
};

/** Where rows come from: an app list, the windows, the web. */
export type Source = {
  /** The rows for `query`, best first. */
  search: (query: string) => Item[];
  /** The launcher closed without running a row: undo what a row's `preview` did. */
  cancel?: () => void;
};

/** Every row of `sources`, in their order, as one source: one list to rank. */
export const joined = (...sources: readonly Source[]): Source => ({
  search: (query) => sources.flatMap((source) => source.search(query)),
  cancel: () => {
    for (const source of sources) {
      source.cancel?.();
    }
  },
});

/** An app with no desktop entry: one the shell draws itself, or a way to open a browser window. */
export type LauncherApp = {
  /** Unique across every source, and kept: use counts are stored by it. */
  key: string;
  name: string;
  comment?: string;
  icon?: string | undefined;
  /** Other words it is found by, as a desktop entry's Keywords. */
  keywords?: readonly string[];
  run: () => void;
};

/** The rows of `apps`, found by name, comment and keywords. */
export const appsSource = (apps: () => readonly LauncherApp[]): Source => ({
  search: (query) =>
    matching(apps(), query, (app) => [app.name, app.comment ?? "", ...(app.keywords ?? [])]).map(
      ({ key, name, comment, icon, run }) => ({
        key,
        label: name,
        ...(comment === undefined ? {} : { detail: comment }),
        icon,
        run,
      }),
    ),
});

/**
 * `items` whose texts hold every word of `query`, case-insensitively, best
 * first: those whose first text starts with the query, then the rest, each in
 * their given order. A blank query keeps every item.
 */
export const matching = <T>(items: readonly T[], query: string, texts: (item: T) => readonly string[]): T[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const start = words.join(" ");
  const found = items
    .map((item) => texts(item).map((text) => text.toLowerCase()))
    .map((lowered, index) => ({ index, lowered }))
    .filter(({ lowered }) => words.every((word) => lowered.some((text) => text.includes(word))));
  const first = (lowered: readonly string[]) => Number(!(lowered[0] ?? "").startsWith(start));
  return found
    .sort((a, b) => first(a.lowered) - first(b.lowered) || a.index - b.index)
    .map(({ index }) => items[index] as T);
};

/** The app of `origins`, each app's origin by its id, whose page `url` is. */
export const appAtOrigin = (origins: ReadonlyMap<string, string>, url: string): string | undefined =>
  [...origins].find(([, origin]) => url === origin || url.startsWith(`${origin}/`))?.[0];

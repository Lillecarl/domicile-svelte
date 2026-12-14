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
    // Text that is no JSON is a count that starts over, not a fault.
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

/**
 * The dock's keys in slot order: `wanted` (which apps, by use) laid into the
 * slots of `previous`. An app still wanted keeps its slot, and a newcomer
 * takes the slot of one that left, so a thumb that learned a slot keeps
 * finding its app there; ordering by rank would move apps between launches.
 */
export const keepSlots = (previous: readonly string[], wanted: readonly string[]): string[] => {
  const kept = new Set(wanted);
  const newcomers = wanted.filter((key) => !previous.includes(key));
  const slots = previous.map((key) => (kept.has(key) ? key : newcomers.shift()));
  return [...slots.filter((key): key is string => key !== undefined), ...newcomers];
};

/** The dock order kept in localStorage; anything unreadable starts over. */
export const readSlots = (text: string | null): string[] => {
  try {
    const parsed: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string") : [];
  } catch {
    // Text that is no JSON is a dock order that starts over, not a fault.
    return [];
  }
};

/** The page a new browser window opens on: the search engine's front page. */
export const browserHome = (engine: string): string => {
  try {
    return new URL(engine.replace("%s", "")).origin;
  } catch {
    // A search engine setting that is no URL opens a blank page.
    return "about:blank";
  }
};

/**
 * The window an app item already has open, the last listed. A launcher item's
 * key is `app:` and its desktop entry's id; a window names the entry with or
 * without `.desktop`. Waydroid opens no new window for an app that runs: it
 * raises the task inside Android, which the desk never hears of.
 */
export const openWindowOf = (
  windows: readonly { readonly key: string; readonly app: string | undefined }[],
  itemKey: string,
): string | undefined => {
  if (!itemKey.startsWith("app:")) {
    return undefined;
  }
  const id = itemKey.slice("app:".length).replace(/\.desktop$/, "");
  return windows.findLast(({ app }) => app !== undefined && app.replace(/\.desktop$/, "") === id)?.key;
};

/** Whether a launcher item runs an Android app: Waydroid names its desktop entries `waydroid.<package>`. */
export const isAndroid = (itemKey: string): boolean => itemKey.startsWith("app:waydroid.");

/** A finger moving up, on home or the notification center: where it went down and last was, and whether it pulls yet. */
export type UpDrag = { readonly startY: number; readonly lastY: number; readonly pulling: boolean };

/** How far up, in CSS pixels, a finger moves before it pulls rather than taps. */
export const PULL_SLOP = 12;

/** A step of a swipe up, as an edge gesture sends. */
export type UpSwipe = { readonly phase: "begin" | "update" | "end"; readonly dy: number; readonly canceled: boolean };

/**
 * The finger moved to `y`. Past PULL_SLOP up it begins to pull, and each move
 * after pulls by what it moved since the last.
 */
export const upDragged = (drag: UpDrag, y: number): [UpDrag, UpSwipe[]] => {
  if (drag.pulling) {
    return [{ ...drag, lastY: y }, [{ phase: "update", dy: y - drag.lastY, canceled: false }]];
  }
  if (drag.startY - y < PULL_SLOP) {
    return [drag, []];
  }
  return [
    { ...drag, lastY: y, pulling: true },
    [
      { phase: "begin", dy: 0, canceled: false },
      { phase: "update", dy: y - drag.startY, canceled: false },
    ],
  ];
};

/** The finger lifted, or the page took it: a pull that began ends. */
export const upLifted = (drag: UpDrag, canceled: boolean): UpSwipe[] =>
  drag.pulling ? [{ phase: "end", dy: 0, canceled }] : [];

/** What decides whether home takes the keyboard: the windows and whether home or Recents shows. */
export type HomeKeys = { readonly count: number; readonly shown: boolean };

/**
 * Whether home takes the keyboard on the step from `before` to `now`: when it
 * opens, when a window closes under it (the compositor focuses the next), and
 * when a window a login restores opens behind it. Never on a step that changes
 * neither: a window that opens takes the keyboard and hides home, and the
 * shell's ask, sent before home hides, lands after the compositor's focus.
 */
export const homeTakesKeys = (before: HomeKeys, now: HomeKeys, restoring: boolean): boolean =>
  now.shown && (!before.shown || now.count < before.count || (restoring && now.count > before.count));

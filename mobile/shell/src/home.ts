import type { KeysTo } from "./layers";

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
 * The window an item already has open, the first of `windows`, which are most
 * recently used first. A launcher item's key is `app:` and its desktop entry's
 * id; a window names the entry with or without `.desktop`. Waydroid opens no
 * new window for an app that runs: it raises the task inside Android, which
 * the desk never hears of. The browser and Files items are windows' `app`.
 */
export const openWindowOf = (
  windows: readonly { readonly key: string; readonly app: string | undefined }[],
  itemKey: string,
): string | undefined => {
  const id = appOfItem(itemKey);
  return id === undefined ? undefined : windows.find(({ app }) => app !== undefined && bareApp(app) === id)?.key;
};

/** `windows`, each with the app `appAt` finds at its page's address where it names none: an app module's. */
export const withModules = <T extends { readonly app: string; readonly url?: string }>(
  windows: readonly T[],
  appAt: (url: string) => string | undefined,
): T[] =>
  windows.map((window) =>
    window.app === "" && window.url !== undefined ? { ...window, app: appAt(window.url) ?? "" } : window,
  );

const bareApp = (app: string): string => app.replace(/\.desktop$/, "");

/** The app a window of this item names, without `.desktop`; undefined for an item no window names. */
const appOfItem = (itemKey: string): string | undefined =>
  itemKey.startsWith("app:") ? bareApp(itemKey.slice("app:".length)) : OWN_ITEMS.has(itemKey) ? itemKey : undefined;

/** The item of a window's `app`, the way openWindowOf pairs them. */
export const itemOfApp = <T extends { readonly key: string }>(items: readonly T[], app: string): T | undefined =>
  items.find(({ key }) => appOfItem(key) === bareApp(app));

/**
 * The apps run most recently that have no window open, as many as `count`:
 * what Recents offers to open again once their windows are closed. `recent`
 * is newest first; a key no item has any more is skipped.
 */
export const closedRecent = <T extends { readonly key: string }>(
  recent: readonly string[],
  items: readonly T[],
  windows: readonly { readonly key: string; readonly app: string | undefined }[],
  count: number,
): T[] =>
  recent
    .filter((key) => openWindowOf(windows, key) === undefined)
    .flatMap((key) => items.filter((item) => item.key === key))
    .slice(0, count);

/** The items whose key is their windows' `app`: a launch shows the one open, as a phone's does. */
const OWN_ITEMS: ReadonlySet<string> = new Set(["browser", "files", "settings"]);

/** Whether a launcher item runs an Android app: Waydroid names its desktop entries `waydroid.<package>`. */
export const isAndroid = (itemKey: string): boolean => itemKey.startsWith("app:waydroid.");

/** Whether a window's `app` is Android's: one app's, or `Waydroid`, Android's whole screen. */
export const isAndroidWindow = (app: string | undefined): boolean =>
  app !== undefined && (app === "Waydroid" || isAndroid(`app:${app}`));

/** What decides where the keys go: the windows, and who the layers give them to. */
export type HomeKeys = { readonly count: number; readonly to: KeysTo };

/**
 * Where the keys move on the step from `before` to `now`, if anywhere. The
 * shell takes them when it starts to show, when a window closes under it (the
 * compositor focuses the next), and when a window a login restores opens
 * behind it; the app gets them back when the shell stops showing. Never on a
 * step that changes neither: a window that opens takes the keyboard and hides
 * home, and the shell's ask, sent before home hides, lands after the
 * compositor's focus.
 */
export const keysMove = (before: HomeKeys, now: HomeKeys, restoring: boolean): KeysTo | undefined => {
  if (now.to === "app") {
    return before.to === "shell" ? "app" : undefined;
  }
  return before.to === "app" || now.count < before.count || (restoring && now.count > before.count)
    ? "shell"
    : undefined;
};

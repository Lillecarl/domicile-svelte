/**
 * The browser windows and the columns, as kept across a restart. Browser
 * windows' ids are no use here: the engine counts them from 1 each time it
 * starts. A native window keeps its key over a shell reload, and its process
 * starts again after a restart (native.ts).
 */
import { type Column, type Columns, columnOf, type Stack, stacksIn } from "./columns";
import { isSavedNative, type OpenNative, relaunched, type SavedNative, type Starting } from "./native";

/** A page to open again. */
export type SavedPage = {
  readonly url: string;
  readonly title: string;
  readonly profile: string;
  readonly isApp: boolean;
  readonly appId: string;
};

/**
 * A saved page with the id it keeps across restarts, which a window's key
 * does not: what is kept of the page elsewhere, as its still, goes by it. A
 * session saved before ids were has none.
 */
type KeptPage = SavedPage & { readonly id?: string };

type SavedWindow = number | string;

type SavedColumn = {
  readonly windows: readonly SavedWindow[];
  readonly width: number;
  readonly full: boolean;
  readonly stacks?: readonly { readonly tabs: readonly SavedWindow[]; readonly front: SavedWindow }[];
};

/** Windows are indexes into `pages`, or a native window's key. */
export type Session = {
  readonly pages: readonly KeptPage[];
  readonly workspaces: readonly (readonly SavedColumn[])[];
  /** The workspace shown. */
  readonly at: number;
  /** Each workspace's screen, by name; none in a session saved before screens were. */
  readonly screens: readonly string[];
  /** The workspaces the other screens showed, by index. */
  readonly shown: readonly number[];
  readonly parked: readonly number[];
  /** The native windows, to start their processes again after a restart. */
  readonly native: readonly SavedNative[];
};

/** A saved page with no window yet. */
export type Asleep = SavedPage & { readonly key: string; readonly id: string };

/** What a browser window says of itself. */
export type Page = {
  readonly url: string;
  readonly title: string;
  readonly profile?: string | undefined;
  readonly isApp: boolean;
  readonly appId: string;
  readonly isPrivate: boolean;
  readonly partition: string;
  readonly popupWindow?: number | undefined;
  readonly width: number;
  readonly height: number;
};

const KEPT = new Set(["http:", "https:", "chrome-extension:", "file:"]);

/**
 * `page` as it is saved, or `undefined` for one that is not: a private page,
 * a popup, a page with storage of its own, an Electron app's (it has no
 * profile), and one whose address opens nothing again.
 */
export const savedOf = (page: Page): SavedPage | undefined => {
  const { url, title, profile, isApp, appId } = page;
  const kept =
    !page.isPrivate &&
    page.partition === "" &&
    page.popupWindow === undefined &&
    page.width === 0 &&
    page.height === 0 &&
    URL.canParse(url) &&
    KEPT.has(new URL(url).protocol);
  return kept && profile !== undefined ? { url, title, profile, isApp, appId } : undefined;
};

/**
 * A stack of the `tabs` that are kept, at least two, showing `front` or, when
 * that one is not kept, the first tab. Not dropped for an unsaved front, as a
 * blank or loading page: its windows would stay in the column as plain
 * cells, and a reload would untab them.
 */
const keptStack = <Tab>(tabs: readonly Tab[], front: Tab | undefined): { tabs: Tab[]; front: Tab }[] => {
  const first = tabs[0];
  if (tabs.length < 2 || first === undefined) {
    return [];
  }
  return [{ tabs: [...tabs], front: front !== undefined && tabs.includes(front) ? front : first }];
};

export const sessionOf = (
  pages: readonly Asleep[],
  native: readonly SavedNative[],
  strips: {
    readonly workspaces: readonly Columns[];
    readonly at: number;
    readonly screens: readonly string[];
    readonly shown: readonly number[];
  },
  parked: readonly string[],
): Session => {
  const nativeKeys = native.map(({ key }) => key);
  const index = new Map(pages.map(({ key }, at) => [key, at]));
  const indexes = (keys: readonly string[]) =>
    keys.flatMap((key) => {
      const at = index.get(key);
      return at === undefined ? [] : [at];
    });
  const saved = (keys: readonly string[]) =>
    keys.flatMap((key): SavedWindow[] => (nativeKeys.includes(key) ? [key] : indexes([key])));
  return {
    pages: pages.map(({ url, title, profile, isApp, appId, id }) => ({ url, title, profile, isApp, appId, id })),
    workspaces: strips.workspaces.map((columns) =>
      columns
        .map((column) => {
          const stacks = stacksIn([column]).flatMap(({ tabs, front }) => keptStack(saved(tabs), saved([front])[0]));
          return {
            windows: saved(column.windows),
            width: column.width,
            full: column.full,
            ...(stacks.length > 0 ? { stacks } : {}),
          };
        })
        .filter(({ windows }) => windows.length > 0),
    ),
    at: strips.at,
    screens: strips.screens,
    shown: strips.shown,
    parked: indexes(parked),
    native,
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const isKeptPage = (value: unknown): value is KeptPage =>
  isRecord(value) &&
  ["url", "title", "profile", "appId"].every((field) => typeof value[field] === "string") &&
  typeof value["isApp"] === "boolean" &&
  (value["id"] === undefined || typeof value["id"] === "string");

/** The session in `text`, or `undefined` for none. */
export const parseSession = (text: string | null): Session | undefined => {
  let value: unknown;
  try {
    value = JSON.parse(text ?? "null");
  } catch {
    return undefined;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  // A session saved without workspaces has one.
  const { pages, columns, workspaces = [columns], at = 0, parked, native = [], screens = [], shown = [] } = value;
  if (
    !Array.isArray(screens) ||
    !screens.every((screen) => typeof screen === "string") ||
    !Array.isArray(shown) ||
    !shown.every((index) => typeof index === "number") ||
    !Array.isArray(native) ||
    !native.every(isSavedNative) ||
    !Array.isArray(pages) ||
    !pages.every(isKeptPage) ||
    !Array.isArray(workspaces) ||
    !Array.isArray(parked) ||
    typeof at !== "number"
  ) {
    return undefined;
  }
  const isIndex = (at: unknown) => typeof at === "number" && at in pages;
  const isWindows = (windows: unknown) =>
    Array.isArray(windows) && windows.every((each) => typeof each === "string" || isIndex(each));
  const isStack = (stack: unknown) => isRecord(stack) && isWindows(stack["tabs"]) && isWindows([stack["front"]]);
  const isColumn = (column: unknown) =>
    isRecord(column) &&
    isWindows(column["windows"]) &&
    typeof column["width"] === "number" &&
    column["width"] > 0 &&
    typeof column["full"] === "boolean" &&
    (column["stacks"] === undefined || (Array.isArray(column["stacks"]) && column["stacks"].every(isStack)));
  const isStrip = (strip: unknown) => Array.isArray(strip) && strip.every(isColumn);
  return workspaces.every(isStrip) && parked.every(isIndex)
    ? { pages, workspaces, at, screens, shown, parked, native }
    : undefined;
};

/** The sleeping page `page` is: an app by its id, any other by its address. */
export const sleeperOf = <T extends SavedPage>(asleep: readonly T[], page: SavedPage): T | undefined =>
  asleep.find(
    (each) =>
      each.profile === page.profile &&
      each.isApp === page.isApp &&
      each.appId === page.appId &&
      (each.url === page.url || (each.isApp && each.appId !== "")),
  );

/**
 * `session` among the windows open already (after a shell reload, all of
 * them): those keep their keys, every other page sleeps under a key of its
 * own, and every other native window is started again. `ids` holds each
 * page's id by its key, `newId` makes one for a page saved without.
 */
export const restored = (
  session: Session,
  open: readonly { readonly key: string; readonly page: SavedPage }[],
  native: readonly OpenNative[] = [],
  newId: () => string = () => crypto.randomUUID(),
): {
  asleep: Asleep[];
  ids: Map<string, string>;
  workspaces: Columns[];
  at: number;
  screens: readonly string[];
  shown: readonly number[];
  parked: string[];
  starting: Starting[];
  commands: string[][];
} => {
  const again = relaunched(session.native, native);
  // A session saved before its native windows were: a key open now stays.
  const nativeKey = (key: string) =>
    session.native.some((each) => each.key === key)
      ? again.keys.get(key)
      : native.some((each) => each.key === key)
        ? key
        : undefined;
  const keys: (string | undefined)[] = session.pages.map(() => undefined);
  const adopt = (same: (saved: SavedPage, page: SavedPage) => boolean) => {
    for (const { key, page } of open) {
      const at = keys.includes(key)
        ? -1
        : session.pages.findIndex((saved, index) => keys[index] === undefined && same(saved, page));
      if (at !== -1) {
        keys[at] = key;
      }
    }
  };
  // Exact ones first, or one window of an app could take another's place.
  adopt((saved, page) => saved.url === page.url && sleeperOf([saved], page) !== undefined);
  adopt((saved, page) => sleeperOf([saved], page) !== undefined);
  const keyed = (at: number) => keys[at] ?? `asleep:${at}`;
  const ids = new Map(session.pages.map(({ id }, at) => [keyed(at), id ?? newId()]));
  return {
    asleep: session.pages.flatMap((page, at) => {
      const key = keyed(at);
      return keys[at] === undefined ? [{ ...page, key, id: ids.get(key) ?? newId() }] : [];
    }),
    ids,
    workspaces: session.workspaces.map((columns) =>
      columns
        .map(({ windows, width, full, stacks = [] }): Column => {
          const keysOf = (saved: readonly SavedWindow[]) =>
            saved.flatMap((each) => {
              if (typeof each === "number") {
                return [keyed(each)];
              }
              const key = nativeKey(each);
              return key === undefined ? [] : [key];
            });
          const kept = stacks.flatMap(({ tabs, front }): Stack[] => keptStack(keysOf(tabs), keysOf([front])[0]));
          return { windows: keysOf(windows), width, full, ...(kept.length > 0 ? { stacks: kept } : {}) };
        })
        .filter(({ windows }) => windows.length > 0),
    ),
    at: session.at,
    screens: session.screens,
    shown: session.shown,
    parked: session.parked.map(keyed),
    starting: again.starting,
    commands: again.commands,
  };
};

/** `columns` with window `from` in its place known as `to`. */
export const renamed = (columns: Columns, from: string, to: string): Columns =>
  columnOf(columns, from) === -1
    ? columns
    : columns
        // `to` may have a column of its own already.
        .map((column) => ({ ...column, windows: column.windows.filter((key) => key !== to) }))
        .filter(({ windows }) => windows.length > 0)
        .map((column) => {
          const rename = (key: string) => (key === from ? to : key);
          const stacks = column.stacks?.map(({ tabs, front }) => ({ tabs: tabs.map(rename), front: rename(front) }));
          return { ...column, windows: column.windows.map(rename), ...(stacks === undefined ? {} : { stacks }) };
        });

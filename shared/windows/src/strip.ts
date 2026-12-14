/**
 * The state of Scrolling.svelte without the drawing: workspaces, the window
 * with the keyboard, parked windows, the workspace each screen shows, and each
 * workspace's scroll. Every action is a pure `(strip, env, ...) => strip`;
 * `normalized` then restores what the Svelte component kept true with effects.
 * What the desktop must be told (focus, open a page) is in `owed`.
 */
import {
  type Box,
  carried,
  center as centered,
  type Columns,
  columnOf,
  consume as consumed,
  consumeOrExpel as consumedOrExpelled,
  type Direction,
  edge,
  expel as expelled,
  filled,
  joined,
  moveColumn as columnMoved,
  moveTab as tabMoved,
  moveWindow as windowMoved,
  neighbor,
  nextPreset,
  nthTab,
  pullIntoStack as pulledIn,
  scrollTo,
  setFull,
  type Sizes,
  spans,
  stackOrUnstack as stackedOrUnstacked,
  successor,
  tabBeside,
  toFront,
  toggleFull,
  unstack as unstacked,
  place,
} from "./columns";
import type { Drop, Size } from "./overview";
import { renamed as renamedIn } from "./session";
import { samePage } from "./visits";
import {
  droppedIn,
  emptyWorkspace,
  isEmpty,
  mapColumns,
  movedTo,
  movedToNewFirst,
  screenOf,
  synced,
  tidied,
  windowsOf,
  workspaceOf,
  type Workspaces,
} from "./workspaces";

/** A screen by name, and the room in it the windows have. The first is home. */
export type Screen = { readonly name: string; readonly room: Box };

/** Every open window, parked ones too. */
export type Open = { readonly tiled: readonly string[]; readonly floating: readonly string[] };

/** A workspace by its number from 1, the one above or below, or the one shown before. */
export type WorkspaceTarget = number | "up" | "down" | "previous";

/** A page as the strip needs it. */
export type PageFacts = {
  readonly key: string;
  readonly url: string;
  readonly profile: string | undefined;
  /** Whether `reopen` may open it again once it closes: not private, not an app, a web address. */
  readonly kept: boolean;
};

/** Where a window came from: the page it opened from, the window it is a dialog of, the agent seat. */
export type Origin = { readonly opener?: string; readonly parent?: string; readonly agent?: string };

/** What a step owes the desktop, in order. */
export type Owed =
  | { readonly kind: "focus"; readonly key: string; readonly warp: boolean }
  /** No window has the keyboard: the shell takes it. */
  | { readonly kind: "shell" }
  /** A native window or the overview took the keyboard: a page that had it lets go. */
  | { readonly kind: "release" }
  | {
      readonly kind: "open";
      readonly url: string;
      readonly profile: string | undefined;
      /** The tab ask it answers, which lapses if no page comes. */
      readonly ask: number | undefined;
    };

/** A page asked for as a tab of `key`, until a page that matches `url` opens. */
export type TabAsk = { readonly id: number; readonly key: string; readonly url: string };

/** A closed page, for `reopen`: `joins` is the tab it came after. */
export type Closed = { readonly url: string; readonly profile: string | undefined; readonly joins: string | undefined };

/** Where a dragged window lands: beside or into a window, on an empty workspace, or parked. */
export type DropTarget = Drop | number | "park";

export type Env = {
  readonly screens: readonly Screen[];
  readonly open: Open;
  /** A new column's width, as a proportion of the view's. */
  readonly width: number;
  readonly presets: readonly number[];
  readonly gap: number;
  readonly tabWidth: number;
  /** The pages, once the desktop has listed them. */
  readonly pages?: readonly PageFacts[] | undefined;
  readonly origins?: ReadonlyMap<string, Origin>;
  /** Whether the desktop reports focus back for `key` when the shell asks for it, as for a native window. */
  readonly echoes?: (key: string) => boolean;
};

export type Strip = {
  readonly workspaces: Workspaces;
  readonly shownOn: ReadonlyMap<string, number>;
  readonly screenHere: string | undefined;
  readonly shownBefore: number | undefined;
  readonly scrolls: ReadonlyMap<number, number>;
  readonly active: string | undefined;
  /** Oldest first. A closed window's key stays until it is shown or parked again. */
  readonly parked: readonly string[];
  readonly overview: boolean;
  /** The windows that held the keyboard, most recent first. */
  readonly history: readonly string[];
  /** The open windows as the last step saw them. */
  readonly known: readonly string[];
  /** The focus the desktop reported last. A new report moves `active`; the same one again does not. */
  readonly reported: string | undefined;
  /** The windows the shell asked the desktop to focus, oldest first, that no report has answered yet. */
  readonly asked: readonly string[];
  readonly owed: readonly Owed[];
  /** A window that takes the keyboard once it opens. */
  readonly wanted: string | undefined;
  /** The pages as last listed, and those new in that listing. */
  readonly seen: readonly string[] | undefined;
  readonly fresh: readonly string[];
  /** Pages the shell opened again, which take no keyboard when they open. */
  readonly quiet: readonly string[];
  readonly fullscreen: readonly string[];
  /** Each parked window's size when it was parked, so it shows again at that size. */
  readonly parkedSizes: ReadonlyMap<string, Size>;
  readonly tabAsks: readonly TabAsk[];
  readonly nextAsk: number;
  /** Oldest first. */
  readonly closed: readonly Closed[];
  readonly pageFacts: readonly PageFacts[];
  /** Each agent seat's own workspace, where the windows it opens open. */
  readonly agentWorkspaces: ReadonlyMap<string, number>;
};

const TAB_ROW = 28;
const TAB_GAP = 2;
const MOST_CLOSED = 25;
const BLANK = "about:blank";
const isBlank = (url: string) => url === "" || url === BLANK;

const namesOf = (env: Env): string[] => {
  const names = env.screens.map(({ name }) => name);
  return names.length === 0 ? ["page"] : names;
};

export const sizesOf = (env: Env, screen: string): Sizes => {
  const room = env.screens.find(({ name }) => name === screen)?.room ?? env.screens[0]?.room;
  return {
    view: room?.width ?? 0,
    gap: env.gap,
    height: room?.height ?? 0,
    tabs: { row: TAB_ROW, least: env.tabWidth, gap: TAB_GAP },
  };
};

export const initial = (env: Env): Strip => ({
  workspaces: [emptyWorkspace(1, namesOf(env)[0] ?? "page")],
  shownOn: new Map(),
  screenHere: undefined,
  shownBefore: undefined,
  scrolls: new Map(),
  active: undefined,
  parked: [],
  overview: false,
  history: [],
  known: [],
  reported: undefined,
  asked: [],
  owed: [],
  wanted: undefined,
  seen: undefined,
  fresh: [],
  quiet: [],
  fullscreen: [],
  parkedSizes: new Map(),
  tabAsks: [],
  nextAsk: 1,
  closed: [],
  pageFacts: [],
  agentWorkspaces: new Map(),
});

/** Drops what the desktop was told. */
export const told = (strip: Strip, them: readonly Owed[]): Strip => ({
  ...strip,
  owed: strip.owed.filter((each) => !them.includes(each)),
});

/**
 * `owed` as it is paid: of the keyboard handoffs, a focus or the shell, only
 * the last. Paid in turn, an earlier one focuses a window for a moment, and
 * its echo reads as the user choosing it.
 */
export const payable = (owed: readonly Owed[]): Owed[] => {
  const last = owed.findLastIndex((each) => each.kind === "focus" || each.kind === "shell");
  return owed.filter((each, at) => at === last || (each.kind !== "focus" && each.kind !== "shell"));
};

/** Whether `key` was not open the time before the pages were last listed. */
export const isNew = (strip: Strip, key: string): boolean =>
  strip.fresh.includes(key) || !(strip.seen ?? []).includes(key);

/** The screen with the keyboard. */
export const hereOf = (strip: Strip, env: Env): string => {
  const names = namesOf(env);
  return strip.screenHere !== undefined && names.includes(strip.screenHere) ? strip.screenHere : (names[0] ?? "page");
};

const firstOn = (workspaces: Workspaces, screen: string) => workspaces.find((each) => each.screen === screen)?.id;

/** The workspace the screen with the keyboard shows. */
export const shownOf = (strip: Strip, env: Env): number => {
  const here = hereOf(strip, env);
  return strip.shownOn.get(here) ?? firstOn(strip.workspaces, here) ?? 1;
};

export const columnsOf = (strip: Strip, id: number): Columns =>
  strip.workspaces.find((each) => each.id === id)?.columns ?? [];

const openKeys = (env: Env): string[] => [...env.open.tiled, ...env.open.floating];

/**
 * `next` as the workspaces, with `show` shown on its screen, which takes the
 * keyboard. Each screen keeps an empty workspace at its end.
 */
export const withWorkspaces = (strip: Strip, next: Workspaces, env: Env, show = shownOf(strip, env)): Strip => {
  const names = namesOf(env);
  const shown = shownOf(strip, env);
  const before = show === shown ? strip.shownBefore : shown;
  const here = screenOf(next, show) ?? hereOf(strip, env);
  const shownOn = new Map(strip.shownOn).set(here, show);
  const workspaces = tidied(next, new Set(names.flatMap((name) => shownOn.get(name) ?? [])), names);
  for (const name of names) {
    const id = shownOn.get(name);
    const first = firstOn(workspaces, name);
    if ((id === undefined || screenOf(workspaces, id) !== name) && first !== undefined) {
      shownOn.set(name, first);
    }
  }
  return {
    ...strip,
    workspaces,
    shownOn,
    screenHere: here,
    shownBefore: workspaces.some(({ id }) => id === before) ? before : undefined,
  };
};

/** The window of workspace `id` that held the keyboard last. */
export const lastIn = (strip: Strip, env: Env, id: number): string | undefined => {
  const workspace = strip.workspaces.find((each) => each.id === id);
  const open = new Set(openKeys(env));
  const keys =
    workspace === undefined ? [] : windowsOf(workspace).filter((key) => open.has(key) && !strip.parked.includes(key));
  return strip.history.find((key) => keys.includes(key)) ?? keys[0];
};

const withActive = (strip: Strip, active: string | undefined): Strip =>
  active === strip.active ? strip : { ...strip, active };

/** The scroll of each screen's shown strip: the active column in view, and no empty view past an end. */
const scrolled = (strip: Strip, env: Env): Strip => {
  if (strip.overview) {
    return strip;
  }
  const shown = shownOf(strip, env);
  const scrolls = new Map(strip.scrolls);
  for (const name of namesOf(env)) {
    const id = strip.shownOn.get(name);
    const sizes = sizesOf(env, name);
    if (id === undefined || sizes.view <= 0) {
      continue;
    }
    const columns = columnsOf(strip, id);
    const across = spans(columns, sizes);
    const now = scrolls.get(id) ?? 0;
    const span = id === shown ? across[columnOf(columns, strip.active)] : undefined;
    scrolls.set(id, filled(span === undefined ? now : scrollTo(now, span, sizes.view), across, sizes.view));
  }
  const same = [...scrolls].every(([id, at]) => strip.scrolls.get(id) === at);
  return same ? strip : { ...strip, scrolls };
};

/**
 * A new listing of the pages: which are new, and the last new one that takes
 * the keyboard. Pages open at the first listing were there before this shell;
 * a page an agent opened, or one the shell opened again, takes none.
 */
const listed = (strip: Strip, env: Env): Strip => {
  const keys = env.pages?.map(({ key }) => key);
  const seen = strip.seen;
  if (
    keys === undefined ||
    (seen !== undefined && keys.length === seen.length && keys.every((key, at) => seen[at] === key))
  ) {
    return strip;
  }
  const fresh = seen === undefined ? [] : keys.filter((key) => !seen.includes(key));
  const taking = fresh.filter((key) => !strip.quiet.includes(key) && env.origins?.get(key)?.agent === undefined).at(-1);
  return {
    ...strip,
    seen: keys,
    fresh,
    quiet: strip.quiet.filter((key) => !fresh.includes(key)),
    wanted: taking ?? strip.wanted,
  };
};

/** The stack each new tiled page joins: its opener's, or the window a tab was asked for, oldest ask first. */
const joinsOf = (strip: Strip, env: Env): { joins: Map<string, string>; tabAsks: readonly TabAsk[] } => {
  const joins = new Map<string, string>();
  for (const [key, { opener }] of env.origins ?? []) {
    if (opener !== undefined && env.open.tiled.includes(key)) {
      joins.set(key, opener);
    }
  }
  const placed = new Set(strip.workspaces.flatMap(windowsOf));
  let tabAsks = strip.tabAsks;
  for (const { key, url } of env.pages ?? []) {
    const [ask, ...rest] = tabAsks;
    if (
      ask !== undefined &&
      env.open.tiled.includes(key) &&
      !placed.has(key) &&
      !joins.has(key) &&
      (isBlank(url) || samePage(url, ask.url))
    ) {
      joins.set(key, ask.key);
      tabAsks = rest;
    }
  }
  return { joins, tabAsks };
};

/** An agent's workspace that went away, emptied and tidied, is the empty one at the end: never the user's. */
const agentsKept = (strip: Strip): ReadonlyMap<string, number> => {
  const ids = new Set(strip.workspaces.map(({ id }) => id));
  const end = strip.workspaces.at(-1)?.id;
  if (end === undefined || [...strip.agentWorkspaces.values()].every((id) => ids.has(id))) {
    return strip.agentWorkspaces;
  }
  return new Map([...strip.agentWorkspaces].map(([agent, id]) => [agent, ids.has(id) ? id : end]));
};

/**
 * Where a new window opens instead of the shown workspace: an agent's on the
 * agent's workspace; a float on its parent's, or on the main screen's shown
 * one, centred there, not on whichever screen has the keyboard.
 */
const homeOf =
  (strip: Strip, env: Env) =>
  (key: string): number | undefined => {
    const origin = env.origins?.get(key);
    if (origin?.agent !== undefined) {
      return agentsKept(strip).get(origin.agent);
    }
    if (!env.open.floating.includes(key)) {
      return undefined;
    }
    const parent = origin?.parent ?? origin?.opener;
    return (
      (parent === undefined ? undefined : workspaceOf(strip.workspaces, parent)) ??
      strip.shownOn.get(namesOf(env)[0] ?? "")
    );
  };

/** `closed` pages kept for `reopen`, each with the tab it came after. */
const remembered = (strip: Strip, closed: readonly string[]): readonly Closed[] => {
  const kept = closed.flatMap((key): Closed[] => {
    const page = strip.pageFacts.find((each) => each.key === key);
    if (page === undefined || !page.kept) {
      return [];
    }
    const columns = strip.workspaces.find((each) => workspaceOf([each], key) !== undefined)?.columns ?? [];
    return [{ url: page.url, profile: page.profile, joins: tabBeside(columns, key, "previous") }];
  });
  return kept.length === 0 ? strip.closed : [...strip.closed, ...kept].slice(-MOST_CLOSED);
};

/**
 * `strip` made whole again after any change: open windows placed and closed
 * ones dropped, a closed active window's place taken by its successor, the
 * active window in front of its stack, its workspace shown, and every shown
 * strip scrolled. Each Svelte effect that wrote state is one line here.
 */
export const normalized = (strip: Strip, env: Env): Strip => {
  const now = openKeys(env);
  const closed = strip.known.filter((key) => !now.includes(key));
  const shown = shownOf(strip, env);
  const open = {
    tiled: env.open.tiled.filter((key) => !strip.parked.includes(key)),
    floating: env.open.floating.filter((key) => !strip.parked.includes(key)),
  };
  const before = listed(strip, env);
  const { joins, tabAsks } = joinsOf(before, env);
  const agentWorkspaces = agentsKept(before);
  let next = withWorkspaces(
    before,
    synced(before.workspaces, open, shown, before.active, env.width, (key) => joins.get(key), homeOf(before, env)),
    env,
  );
  next = {
    ...next,
    known: now,
    history: next.history.filter((key) => now.includes(key)),
    asked: next.asked.filter((key) => now.includes(key)),
    fullscreen: next.fullscreen.filter((key) => now.includes(key)),
    tabAsks,
    agentWorkspaces,
    closed: remembered(strip, closed),
    pageFacts: env.pages ?? strip.pageFacts,
  };
  const gone = next.active;
  if (gone !== undefined && (!now.includes(gone) || next.parked.includes(gone))) {
    const taking = closed.includes(gone) ? successor(columnsOf(strip, shown), gone) : undefined;
    next = withActive(
      next,
      taking !== undefined && now.includes(taking) && !next.parked.includes(taking) ? taking : lastIn(next, env, shown),
    );
  }
  const wanted = next.wanted;
  if (wanted !== undefined && now.includes(wanted)) {
    next = { ...withActive(next, wanted), wanted: undefined };
  }
  const key = next.active;
  const id = workspaceOf(next.workspaces, key);
  if (key !== undefined && id !== undefined) {
    const columns = columnsOf(next, id);
    if (toFront(columns, key) !== columns) {
      next = { ...next, workspaces: mapColumns(next.workspaces, id, (each) => toFront(each, key)) };
    }
    if (id !== shownOf(next, env)) {
      next = withWorkspaces(next, next.workspaces, env, id);
    }
  }
  if (key !== undefined && next.history[0] !== key) {
    next = { ...next, history: [key, ...next.history.filter((each) => each !== key)] };
  }
  return scrolled(next, env);
};

/**
 * The desktop reports `key` has the keyboard: it is active, and comes back if
 * parked. A report for a window not open yet waits until it is listed. The
 * desktop answers focus requests in order, so a report of a request that a
 * later one replaced is its late echo, and changes nothing.
 */
export const reported = (strip: Strip, env: Env, key: string | undefined): Strip => {
  if (key === strip.reported) {
    return strip;
  }
  if (key === undefined) {
    return { ...strip, reported: key };
  }
  if (!openKeys(env).includes(key)) {
    return strip;
  }
  const at = strip.asked.indexOf(key);
  if (at !== -1 && at < strip.asked.length - 1) {
    return { ...strip, reported: key, asked: strip.asked.slice(at + 1) };
  }
  return {
    ...strip,
    reported: key,
    asked: [],
    active: key,
    overview: false,
    parked: strip.parked.filter((each) => each !== key),
    owed: [...strip.owed, { kind: "release" }],
  };
};

/**
 * `after` owing the desktop its active window, when the shell, not a report,
 * changed it; one the desktop echoes is recorded as asked.
 */
const owing = (before: Strip, env: Env, after: Strip): Strip => {
  const key = after.active;
  if (key === before.active) {
    return after;
  }
  const last = after.owed.at(-1);
  const owedAlready = key !== undefined && last?.kind === "focus" && last.key === key;
  const owed: Owed = key === undefined ? { kind: "shell" } : { kind: "focus", key, warp: false };
  return {
    ...after,
    asked: key !== undefined && env.echoes?.(key) === true ? [...after.asked, key] : after.asked,
    owed: owedAlready ? after.owed : [...after.owed, owed],
  };
};

/** `action` applied and made whole. */
export const acted = <A extends unknown[]>(
  strip: Strip,
  env: Env,
  action: (strip: Strip, env: Env, ...args: A) => Strip,
  ...args: A
): Strip => owing(strip, env, normalized(action(strip, env, ...args), env));

/** `after`, whose focus owed since `before` also moves the pointer to the window, as one focused from the keyboard. */
export const warped = (before: Strip, after: Strip): Strip => {
  const start = after.owed.findIndex((each) => !before.owed.includes(each));
  return start === -1
    ? after
    : {
        ...after,
        owed: after.owed.map((each, at) => (at >= start && each.kind === "focus" ? { ...each, warp: true } : each)),
      };
};

/**
 * One step on new inputs. A window that opens with the keyboard is placed
 * beside the window that had it before: reported first, it would be placed
 * beside itself, which is at the end.
 */
export const stepped = (strip: Strip, env: Env, focused: string | undefined): Strip => {
  const placed = owing(strip, env, normalized(strip, env));
  return normalized(reported(placed, env, focused), env);
};

/** Give `key` the keyboard, even if it is the active window already. */
export const focus = (strip: Strip, _env: Env, key: string): Strip => ({
  ...withActive(strip, key),
  owed: [...strip.owed, { kind: "focus", key, warp: false }],
});

/** Make `key` the active window without giving it the keyboard, as a float a drag moves. */
export const activate = (strip: Strip, _env: Env, key: string): Strip => withActive(strip, key);

/** Give the keyboard back to the active window, or to the overview. */
export const refocus = (strip: Strip, env: Env): Strip =>
  strip.active !== undefined && openKeys(env).includes(strip.active)
    ? focus(strip, env, strip.active)
    : strip.overview
      ? { ...strip, owed: [...strip.owed, { kind: "shell" }] }
      : strip;

/** `key` takes the keyboard once it opens, placed beside the active window. */
export const want = (strip: Strip, _env: Env, key: string): Strip => ({ ...strip, wanted: key });

/** A page the shell opens again, which takes no keyboard when it opens. */
export const quieted = (strip: Strip, _env: Env, key: string): Strip => ({ ...strip, quiet: [...strip.quiet, key] });

/** The last session's workspaces and parked windows put in place, showing `show`. */
export const restored = (
  strip: Strip,
  env: Env,
  all: Workspaces,
  show: number,
  parked: readonly string[],
  alsoShown: readonly number[] = [],
): Strip => {
  const shownOn = new Map(strip.shownOn);
  for (const id of alsoShown) {
    const screen = screenOf(all, id);
    if (screen !== undefined) {
      shownOn.set(screen, id);
    }
  }
  return {
    ...withWorkspaces(
      { ...strip, shownOn, parked: [...parked, ...strip.parked.filter((key) => !parked.includes(key))] },
      all,
      env,
      show,
    ),
    shownBefore: undefined,
  };
};

/** A window's key is now `to`, wherever `from` was. */
export const renamed = (strip: Strip, _env: Env, from: string, to: string): Strip => {
  if (from === to) {
    return strip;
  }
  const rename = (key: string) => (key === from ? to : key);
  // `to` may be listed already: it keeps its first place.
  const renameAll = (keys: readonly string[]) => [...new Set(keys.map(rename))];
  const renameMaybe = (key: string | undefined) => (key === undefined ? undefined : rename(key));
  // Placed, `from` keeps its place, and a column `to` has on any workspace goes.
  const fromPlaced = workspaceOf(strip.workspaces, from) !== undefined;
  const withoutTo = (columns: Columns): Columns =>
    columns
      .map((column) => ({ ...column, windows: column.windows.filter((key) => key !== to) }))
      .filter(({ windows }) => windows.length > 0);
  const workspaces = fromPlaced
    ? strip.workspaces.map((each) => ({
        ...each,
        columns: renamedIn(withoutTo(each.columns), from, to),
        floating: each.floating.filter((key) => key !== to).map(rename),
      }))
    : strip.workspaces;
  const parkedSize = strip.parkedSizes.get(from);
  const parkedSizes = new Map([...strip.parkedSizes].filter(([key]) => key !== from));
  if (parkedSize !== undefined && !parkedSizes.has(to)) {
    parkedSizes.set(to, parkedSize);
  }
  return {
    ...strip,
    workspaces,
    parked: renameAll(strip.parked).filter((key) => workspaceOf(workspaces, key) === undefined),
    known: renameAll(strip.known),
    history: renameAll(strip.history),
    active: renameMaybe(strip.active),
    asked: renameAll(strip.asked),
    wanted: renameMaybe(strip.wanted),
    quiet: renameAll(strip.quiet),
    fullscreen: renameAll(strip.fullscreen),
    parkedSizes,
    tabAsks: strip.tabAsks.map((ask) => ({ ...ask, key: rename(ask.key) })),
    owed: strip.owed.map((owed) => (owed.kind === "focus" ? { ...owed, key: rename(owed.key) } : owed)),
  };
};

export const setFullscreen = (strip: Strip, _env: Env, key: string, on: boolean): Strip =>
  strip.fullscreen.includes(key) === on
    ? strip
    : { ...strip, fullscreen: on ? [...strip.fullscreen, key] : strip.fullscreen.filter((each) => each !== key) };

/** Fill the screen with the active window, or put it back on the strip. */
export const toggleFullscreen = (strip: Strip, env: Env): Strip =>
  strip.active === undefined || !openKeys(env).includes(strip.active)
    ? strip
    : setFullscreen(strip, env, strip.active, !strip.fullscreen.includes(strip.active));

/** Ask for a blank page as a tab of `key`'s stack, in its profile. */
export const askTab = (strip: Strip, env: Env, key = strip.active): Strip => {
  if (key === undefined) {
    return strip;
  }
  const id = strip.nextAsk;
  const profile = env.pages?.find((page) => page.key === key)?.profile;
  return {
    ...strip,
    nextAsk: id + 1,
    tabAsks: [...strip.tabAsks, { id, key, url: BLANK }],
    owed: [...strip.owed, { kind: "open", url: BLANK, profile, ask: id }],
  };
};

/** A tab ask no page answered in time: it must not take a page opened later. */
export const askLapsed = (strip: Strip, _env: Env, id: number): Strip =>
  strip.tabAsks.some((each) => each.id === id)
    ? { ...strip, tabAsks: strip.tabAsks.filter((each) => each.id !== id) }
    : strip;

/** Open the page closed last again, in the stack it was in. */
export const reopen = (strip: Strip, _env: Env): Strip => {
  const last = strip.closed.at(-1);
  if (last === undefined) {
    return strip;
  }
  const joins = last.joins !== undefined && strip.known.includes(last.joins) ? last.joins : undefined;
  const id = strip.nextAsk;
  return {
    ...strip,
    closed: strip.closed.slice(0, -1),
    nextAsk: joins === undefined ? id : id + 1,
    tabAsks: joins === undefined ? strip.tabAsks : [...strip.tabAsks, { id, key: joins, url: last.url }],
    owed: [
      ...strip.owed,
      { kind: "open", url: last.url, profile: last.profile, ask: joins === undefined ? undefined : id },
    ],
  };
};

/** Make workspace `target` of the main screen agent seat `agent`'s own. Shows nothing. */
export const chooseAgentWorkspace = (strip: Strip, env: Env, agent: string, target: number): Strip => {
  const id = idOf(strip, env, target, namesOf(env)[0]);
  return id === undefined ? strip : { ...strip, agentWorkspaces: new Map(strip.agentWorkspaces).set(agent, id) };
};

/** Show workspace `id`, and focus its window that held the keyboard last. */
export const showWorkspace = (strip: Strip, env: Env, id: number): Strip =>
  id === shownOf(strip, env)
    ? strip
    : withActive(withWorkspaces(strip, strip.workspaces, env, id), lastIn(strip, env, id));

/** A workspace of `screen` by number from 1, the one above or below, or the one shown before. */
export const idOf = (
  strip: Strip,
  env: Env,
  target: WorkspaceTarget,
  screen = hereOf(strip, env),
): number | undefined => {
  const own = strip.workspaces.filter((each) => each.screen === screen);
  const at = own.findIndex(({ id }) => id === strip.shownOn.get(screen));
  const last = own.length - 1;
  switch (target) {
    case "up":
      return own[Math.max(0, at - 1)]?.id;
    case "down":
      return own[Math.min(last, at + 1)]?.id;
    case "previous":
      return strip.shownBefore;
    default:
      return own[Math.max(0, Math.min(last, target - 1))]?.id;
  }
};

/** Show a workspace of `screen`, and focus its window that held the keyboard last. */
export const focusWorkspace = (strip: Strip, env: Env, target: WorkspaceTarget, screen?: string): Strip => {
  const id = idOf(strip, env, target, screen);
  return id === undefined ? strip : showWorkspace(strip, env, id);
};

const screenBeside = (strip: Strip, env: Env, side: "left" | "right"): string | undefined => {
  const order = [...env.screens].sort((one, other) => one.room.x - other.room.x).map(({ name }) => name);
  const at = order.indexOf(hereOf(strip, env));
  return order[side === "left" ? at - 1 : at + 1];
};

const screenFor = (strip: Strip, env: Env, target: string): string | undefined =>
  target === "left" || target === "right"
    ? screenBeside(strip, env, target)
    : namesOf(env).includes(target)
      ? target
      : undefined;

const shownOnScreen = (strip: Strip, screen: string | undefined): number | undefined =>
  screen === undefined ? undefined : (strip.shownOn.get(screen) ?? firstOn(strip.workspaces, screen));

/** Give the keyboard to the screen left or right, or by name. */
export const focusScreen = (strip: Strip, env: Env, target: string): Strip => {
  const id = shownOnScreen(strip, screenFor(strip, env, target));
  return id === undefined ? strip : showWorkspace(strip, env, id);
};

/** Move the active window's column to the screen left or right, or by name, onto the workspace it shows. */
export const moveToScreen = (strip: Strip, env: Env, target: string): Strip => {
  const key = strip.active;
  const id = shownOnScreen(strip, screenFor(strip, env, target));
  if (key === undefined || id === undefined || id === workspaceOf(strip.workspaces, key)) {
    return strip;
  }
  return withWorkspaces(strip, movedTo(strip.workspaces, key, id, "column", lastIn(strip, env, id)), env, id);
};

/** Focus the neighbor of the active window in `direction`; past the strip's end, the screen beside. */
export const move = (strip: Strip, env: Env, direction: Direction): Strip => {
  const columns = columnsOf(strip, shownOf(strip, env));
  const next = neighbor(columns, strip.active, direction);
  if (next !== undefined) {
    return withActive(strip, next);
  }
  const atEnd =
    (direction === "left" || direction === "right") &&
    edge(columns, strip.active, direction === "left" ? "first" : "last") === strip.active;
  return atEnd ? focusScreen(strip, env, direction) : strip;
};

/**
 * Focus the window `direction`; past the column's end, the workspace below or
 * above. With no active window, as on the empty last workspace, up and down
 * still go to the workspace beside.
 */
export const go = (strip: Strip, env: Env, direction: Direction): Strip =>
  direction === "left" ||
  direction === "right" ||
  neighbor(columnsOf(strip, shownOf(strip, env)), strip.active, direction) !== undefined
    ? move(strip, env, direction)
    : focusWorkspace(strip, env, direction);

/** Focus the first or last column, in the active window's row. */
export const moveToEdge = (strip: Strip, env: Env, end: "first" | "last"): Strip =>
  withActive(strip, edge(columnsOf(strip, shownOf(strip, env)), strip.active, end) ?? strip.active);

/** Focus the tab before or after the active window in its stack. */
export const focusTab = (strip: Strip, env: Env, side: "previous" | "next"): Strip =>
  strip.active === undefined
    ? strip
    : withActive(strip, tabBeside(columnsOf(strip, shownOf(strip, env)), strip.active, side) ?? strip.active);

/** Focus the `n`th tab, from 1, of the active window's stack. */
export const focusNthTab = (strip: Strip, env: Env, n: number): Strip =>
  strip.active === undefined
    ? strip
    : withActive(strip, nthTab(columnsOf(strip, shownOf(strip, env)), strip.active, n) ?? strip.active);

/** `change` on the strip that holds `key`. */
export const rearrange = (
  strip: Strip,
  env: Env,
  change: (columns: Columns, key: string) => Columns,
  key = strip.active,
): Strip => {
  const id = workspaceOf(strip.workspaces, key);
  return key === undefined || id === undefined
    ? strip
    : withWorkspaces(
        strip,
        mapColumns(strip.workspaces, id, (columns) => change(columns, key)),
        env,
      );
};

const takeTo = (strip: Strip, env: Env, target: WorkspaceTarget, what: "column" | "window"): Strip => {
  const key = strip.active;
  const shown = shownOf(strip, env);
  if (key === undefined || workspaceOf(strip.workspaces, key) !== shown) {
    return strip;
  }
  const onTop = target === "up" && firstOn(strip.workspaces, hereOf(strip, env)) === shown;
  const id = onTop ? undefined : idOf(strip, env, target);
  if (id === undefined) {
    return onTop ? withWorkspaces(strip, movedToNewFirst(strip.workspaces, key, what), env) : strip;
  }
  return id === shown
    ? strip
    : withWorkspaces(strip, movedTo(strip.workspaces, key, id, what, lastIn(strip, env, id)), env);
};

/** Move the active window's column to a workspace. Up from the first, to a new first one. */
export const moveToWorkspace = (strip: Strip, env: Env, target: WorkspaceTarget): Strip =>
  takeTo(strip, env, target, "column");

/** Move the active window up or down in its column, or from its end to the next workspace. */
export const moveWindowOrToWorkspace = (strip: Strip, env: Env, direction: "up" | "down"): Strip => {
  const columns = columnsOf(strip, shownOf(strip, env));
  return neighbor(columns, strip.active, direction) === undefined || columnOf(columns, strip.active) === -1
    ? takeTo(strip, env, direction, "window")
    : rearrange(strip, env, (now, key) => windowMoved(now, key, direction));
};

/** Carry the active window `direction`; past the strip's end to the screen beside, past the column's to the next workspace. */
export const carry = (strip: Strip, env: Env, direction: Direction): Strip => {
  const key = strip.active;
  if (key === undefined) {
    return strip;
  }
  if (carried(columnsOf(strip, shownOf(strip, env)), key, direction, env.width) !== "edge") {
    return rearrange(strip, env, (now, each) => {
      const next = carried(now, each, direction, env.width);
      return next === "edge" ? now : next;
    });
  }
  return direction === "left" || direction === "right"
    ? moveToScreen(strip, env, direction)
    : takeTo(strip, env, direction, "window");
};

export const join = (strip: Strip, env: Env, direction: Direction): Strip =>
  rearrange(strip, env, (now, key) => joined(now, key, direction));
export const consumeOrExpel = (strip: Strip, env: Env, side: "left" | "right"): Strip =>
  rearrange(strip, env, (now, key) => consumedOrExpelled(now, key, side, env.width));
export const consume = (strip: Strip, env: Env): Strip => rearrange(strip, env, consumed);
export const expel = (strip: Strip, env: Env): Strip =>
  rearrange(strip, env, (now, key) => expelled(now, key, env.width));
export const moveColumn = (strip: Strip, env: Env, to: "left" | "right" | "first" | "last"): Strip =>
  rearrange(strip, env, (now, key) => columnMoved(now, key, to));
export const moveWindow = (strip: Strip, env: Env, direction: "up" | "down"): Strip =>
  rearrange(strip, env, (now, key) => windowMoved(now, key, direction));
export const stackOrUnstack = (strip: Strip, env: Env, side: "left" | "right"): Strip =>
  rearrange(strip, env, (now, key) => stackedOrUnstacked(now, key, side, env.width));
export const pullIntoStack = (strip: Strip, env: Env): Strip => rearrange(strip, env, pulledIn);
export const unstack = (strip: Strip, env: Env): Strip => rearrange(strip, env, unstacked);
export const moveTab = (strip: Strip, env: Env, side: "previous" | "next"): Strip =>
  rearrange(strip, env, (now, key) => tabMoved(now, key, side));
export const maximize = (strip: Strip, env: Env): Strip => rearrange(strip, env, toggleFull);
export const setMaximized = (strip: Strip, env: Env, key: string, on: boolean): Strip =>
  rearrange(strip, env, (now) => setFull(now, key, on), key);
export const cycleWidth = (strip: Strip, env: Env): Strip =>
  rearrange(strip, env, (now, key) => nextPreset(now, key, env.presets));

/** Scroll the active window's column to the middle of the view. */
export const center = (strip: Strip, env: Env): Strip => {
  const shown = shownOf(strip, env);
  const columns = columnsOf(strip, shown);
  const sizes = sizesOf(env, hereOf(strip, env));
  const span = spans(columns, sizes)[columnOf(columns, strip.active)];
  return span === undefined
    ? strip
    : { ...strip, scrolls: new Map(strip.scrolls).set(shown, centered(span, sizes.view)) };
};

/** Take `key` off the strip; the active one hands the keyboard to its neighbor. */
export const park = (strip: Strip, env: Env, key = strip.active): Strip => {
  if (key === undefined || !openKeys(env).includes(key)) {
    return strip;
  }
  const parked = [...strip.parked.filter((each) => each !== key), key];
  const size = tileSize(strip, env, key);
  const parkedSizes = size === undefined ? strip.parkedSizes : new Map(strip.parkedSizes).set(key, size);
  if (key !== strip.active) {
    return { ...strip, parked, parkedSizes };
  }
  const columns = columnsOf(strip, shownOf(strip, env));
  const next =
    tabBeside(columns, key, "next") ??
    (["left", "right", "up", "down"] as const)
      .map((direction) => neighbor(columns, key, direction))
      .find((found) => found !== undefined && found !== key);
  return { ...strip, parked, parkedSizes, active: next };
};

const tileSize = (strip: Strip, env: Env, key: string): Size | undefined => {
  const workspace = strip.workspaces.find((each) => columnOf(each.columns, key) !== -1);
  const box = workspace === undefined ? undefined : place(workspace.columns, sizesOf(env, workspace.screen)).get(key);
  return box === undefined ? undefined : { width: box.width, height: box.height };
};

/**
 * Bring `key` back, parked or not, and give it the keyboard. It is placed
 * beside the active window first: made active before that, it would be placed
 * beside itself, which is at the end.
 */
export const bring = (strip: Strip, env: Env, key: string): Strip =>
  focus(normalized({ ...strip, overview: false, parked: strip.parked.filter((each) => each !== key) }, env), env, key);

/** `bring`, and the pointer follows, as for a window focused from the keyboard. */
export const show = (strip: Strip, env: Env, key: string): Strip => warped(strip, bring(strip, env, key));

const tileSizes = (strip: Strip, env: Env): Map<string, Size> =>
  new Map(
    strip.workspaces.flatMap((each) =>
      [...place(each.columns, sizesOf(env, each.screen))].map(([key, { width, height }]): [string, Size] => [
        key,
        { width, height },
      ]),
    ),
  );

/** The tiled windows `after` gives another size than `before`. */
export const resized = (before: Strip, after: Strip, env: Env): string[] => {
  const was = tileSizes(before, env);
  return [...tileSizes(after, env)].flatMap(([key, size]) => {
    const old = was.get(key);
    return old !== undefined && (old.width !== size.width || old.height !== size.height) ? [key] : [];
  });
};

/** Open the overview, or close it on the active window. */
export const toggleOverview = (strip: Strip, env: Env): Strip =>
  strip.overview
    ? refocus({ ...strip, overview: false }, env)
    : { ...strip, overview: true, owed: [...strip.owed, { kind: "release" }] };

export const setOverview = (strip: Strip, env: Env, open: boolean): Strip =>
  open === strip.overview ? strip : toggleOverview(strip, env);

/**
 * A dragged window let go at `where`: parked, or placed there and given the
 * keyboard. A floating window keeps its own place.
 */
export const dropped = (strip: Strip, env: Env, key: string, where: DropTarget): Strip => {
  if (where === "park") {
    return strip.parked.includes(key) ? strip : park(withActive(strip, key), env, key);
  }
  const back = strip.parked.includes(key)
    ? normalized({ ...strip, parked: strip.parked.filter((each) => each !== key) }, env)
    : strip;
  const active = withActive(back, key);
  if (!active.workspaces.some((each) => columnOf(each.columns, key) !== -1)) {
    return active;
  }
  const moved = droppedIn(active.workspaces, key, where, env.width);
  return withWorkspaces(active, moved, env, workspaceOf(moved, key));
};

/** `items` with the windows that held the keyboard last first; the rest keep their order after them. */
export const recentFirst = <T extends { readonly key: string }>(items: readonly T[], strip: Strip): T[] => {
  const rank = (key: string) => {
    const at = strip.history.indexOf(key);
    return at === -1 ? strip.history.length : at;
  };
  return items
    .map((item, at) => ({ item, at }))
    .sort((one, other) => rank(one.item.key) - rank(other.item.key) || one.at - other.at)
    .map(({ item }) => item);
};

/** Every workspace of `screen` from the top, and whether it is the one it shows. */
export const listWorkspaces = (
  strip: Strip,
  env: Env,
  screen = hereOf(strip, env),
): { id: number; shown: boolean; empty: boolean }[] =>
  strip.workspaces
    .filter((each) => each.screen === screen)
    .map((each) => ({ id: each.id, shown: each.id === strip.shownOn.get(screen), empty: isEmpty(each) }));

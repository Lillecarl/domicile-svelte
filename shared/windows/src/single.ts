/**
 * The state of Single.svelte without the drawing: one window shown at a time,
 * filling the room, as on a phone. Only the shell changes which: `show`, a
 * new window opening, or the shown window closing. A focus report never does:
 * a window that takes the keyboard while it is not shown gives it back. An
 * app in front may hand over to another of its own windows (`requested`).
 *
 * Every action is a pure `(single, env, ...) => single`; `normalized` keeps it
 * whole as windows open and close. What the desktop must be told is in `owed`.
 */
import type { Direction } from "./columns";
import type { Open, Origin, Owed, PageFacts } from "./layout";
import { sameProcess } from "./native";

/** A client window as this layout needs it. */
export type Native = {
  /** Its desktop file ID: a window that replaces another is of the same app. */
  readonly app: string;
  /** Open before the shell started: it takes nothing when it is first seen. */
  readonly alreadyOpen: boolean;
  /** The process that opened it, where the compositor knows it. */
  readonly pid?: number | undefined;
  readonly pidfdInode?: number | undefined;
};

export type Env = {
  readonly open: Open;
  /** The client windows, by key. */
  readonly natives: ReadonlyMap<string, Native>;
  /** The pages, once the desktop has listed them. */
  readonly pages?: readonly PageFacts[] | undefined;
  readonly origins?: ReadonlyMap<string, Origin>;
  /** Whether the desktop reports focus back for `key` when the shell asks for it, as for a native window. */
  readonly echoes?: (key: string) => boolean;
  /** The shell draws over every window, as a phone's Home and Recents do: the keyboard is the shell's. */
  readonly covered: boolean;
};

/** A client window that closed, which a new window of its app may replace. */
export type Gone = {
  readonly key: string;
  readonly app: string;
  /** When it closed, in milliseconds. */
  readonly at: number;
  readonly shown: boolean;
  /** Its place in `order`. */
  readonly place: number;
};

export type Single = {
  /** Every open window, the one shown last first. */
  readonly order: readonly string[];
  readonly shown: string | undefined;
  /** The open windows as the last step saw them, and the app of each client window. */
  readonly known: readonly string[];
  readonly apps: ReadonlyMap<string, string>;
  /** The focus the desktop reported last. */
  readonly reported: string | undefined;
  /** The windows the shell asked the desktop to focus, oldest first, that no report has answered yet. */
  readonly asked: readonly string[];
  readonly owed: readonly Owed[];
  /** A window that is shown once it opens. */
  readonly wanted: string | undefined;
  /** The pages as last listed, and those new in that listing. */
  readonly seen: readonly string[] | undefined;
  readonly fresh: readonly string[];
  /** Pages the shell opened again, which are not shown when they open. */
  readonly quiet: readonly string[];
  readonly fullscreen: readonly string[];
  /** Client windows that closed lately, oldest first. */
  readonly gone: readonly Gone[];
  /** The last session's order while any of its windows is still to open. */
  readonly remembered: readonly string[];
};

/**
 * How soon after a window closes a new one of the same app replaces it.
 * Waydroid closes an Android app's window when the shell hides it and opens a
 * new one at once (measured on the FP4: three windows in 0.3 s).
 */
export const REPLACED_WITHIN_MS = 1000;

export const initial = (): Single => ({
  order: [],
  shown: undefined,
  known: [],
  apps: new Map(),
  reported: undefined,
  asked: [],
  owed: [],
  wanted: undefined,
  seen: undefined,
  fresh: [],
  quiet: [],
  fullscreen: [],
  gone: [],
  remembered: [],
});

const openKeys = (env: Env): string[] => [...env.open.tiled, ...env.open.floating];
const isOpen = (env: Env, key: string | undefined): key is string =>
  key !== undefined && (env.open.tiled.includes(key) || env.open.floating.includes(key));
const isAgents = (env: Env, key: string): boolean => env.origins?.get(key)?.agent !== undefined;

/** The open window a float is drawn over: its dialog parent or the page that opened it. */
export const parentOf = (env: Env, key: string): string | undefined => {
  if (!env.open.floating.includes(key)) {
    return undefined;
  }
  const origin = env.origins?.get(key);
  const parent = origin?.parent ?? origin?.opener;
  return parent !== key && isOpen(env, parent) ? parent : undefined;
};

/** The window that shows for `key`: a float shows over its parent. */
const showing = (env: Env, key: string): string => parentOf(env, key) ?? key;

/** Whether `key` is the shown window or a float over it. */
export const isShowing = (single: Single, env: Env, key: string): boolean =>
  single.shown !== undefined && showing(env, key) === single.shown;

/** Whether `key` was not open the time before the pages were last listed. */
export const isNew = (single: Single, key: string): boolean =>
  single.fresh.includes(key) || !(single.seen ?? []).includes(key);

/** `single` owing the desktop a keyboard handoff to `key`, or to the shell; the same one twice in a row is one. */
const owe = (single: Single, env: Env, key: string | undefined): Single => {
  const owed: Owed = key === undefined ? { kind: "shell" } : { kind: "focus", key, warp: false };
  const last = single.owed.at(-1);
  if (last?.kind === owed.kind && (last.kind !== "focus" || (owed.kind === "focus" && last.key === owed.key))) {
    return single;
  }
  return {
    ...single,
    asked: key !== undefined && env.echoes?.(key) === true ? [...single.asked, key] : single.asked,
    owed: [...single.owed, owed],
  };
};

/** `key` shown, first in `order`. */
const withShown = (single: Single, key: string | undefined): Single =>
  key === undefined
    ? { ...single, shown: undefined }
    : { ...single, shown: key, order: [key, ...single.order.filter((each) => each !== key)] };

/**
 * A new listing of the pages: which are new, and the last new one that is
 * shown. Pages open at the first listing were there before this shell; a page
 * an agent opened, or one the shell opened again, is not shown.
 */
const listed = (single: Single, env: Env): Single => {
  const keys = env.pages?.map(({ key }) => key);
  const seen = single.seen;
  if (
    keys === undefined ||
    (seen !== undefined && keys.length === seen.length && keys.every((key, at) => seen[at] === key))
  ) {
    return single;
  }
  const fresh = seen === undefined ? [] : keys.filter((key) => !seen.includes(key));
  const taking = fresh.filter((key) => !single.quiet.includes(key) && !isAgents(env, key)).at(-1);
  return {
    ...single,
    seen: keys,
    fresh,
    quiet: single.quiet.filter((key) => !fresh.includes(key)),
    wanted: taking ?? single.wanted,
  };
};

/** Where `key` goes in `order` by the last session's order: before the first window that came after it; -1 for the end. */
const rememberedPlace = (remembered: readonly string[], order: readonly string[], key: string): number => {
  const at = remembered.indexOf(key);
  if (at === -1) {
    return -1;
  }
  return order.findIndex((each) => {
    const was = remembered.indexOf(each);
    return was === -1 || was > at;
  });
};

/**
 * `single` made whole after any change: closed windows dropped and new ones
 * placed, a new window of an app taking the place of one that closed just
 * before, a wanted window shown, and nothing shown once the shown window
 * closes. `now` is the time in milliseconds.
 */
export const normalized = (single: Single, env: Env, now: number): Single => {
  const open = openKeys(env);
  const closed = single.known.filter((key) => !open.includes(key));
  const added = open.filter((key) => !single.known.includes(key));
  let next = listed(single, env);

  const gone = [
    ...next.gone.filter(({ at }) => now - at < REPLACED_WITHIN_MS),
    ...closed.flatMap((key): Gone[] => {
      const app = next.apps.get(key);
      return app === undefined
        ? []
        : [{ key, app, at: now, shown: key === next.shown, place: next.order.indexOf(key) }];
    }),
  ];
  // Each new client window that replaces one of its app, by the one it replaces.
  const replacing = new Map<string, Gone>();
  for (const key of added) {
    const native = env.natives.get(key);
    const replaced = native === undefined ? undefined : gone.find(({ app }) => app === native.app);
    if (replaced !== undefined && !native?.alreadyOpen) {
      replacing.set(key, replaced);
      gone.splice(gone.indexOf(replaced), 1);
    }
  }
  const newNatives = added.filter((key) => {
    const native = env.natives.get(key);
    return native !== undefined && !native.alreadyOpen && !replacing.has(key) && !isAgents(env, key);
  });

  let order = next.order.filter((key) => open.includes(key));
  for (const key of added.filter((each) => !order.includes(each))) {
    const place = replacing.get(key)?.place ?? rememberedPlace(next.remembered, order, key);
    order = place === -1 ? [...order, key] : [...order.slice(0, place), key, ...order.slice(place)];
  }
  next = {
    ...next,
    order,
    known: open,
    apps: new Map([...env.natives].map(([key, { app }]) => [key, app])),
    asked: next.asked.filter((key) => open.includes(key)),
    fullscreen: next.fullscreen
      .map((key) => [...replacing].find(([, { key: was }]) => was === key)?.[0] ?? key)
      .filter((key) => open.includes(key)),
    gone,
    remembered: next.remembered.every((key) => open.includes(key)) ? [] : next.remembered,
    wanted: newNatives.at(-1) ?? next.wanted,
  };

  if (next.shown !== undefined && !open.includes(next.shown)) {
    next = owe(withShown(next, undefined), env, undefined);
  }
  for (const [key, replaced] of replacing) {
    if (replaced.shown && next.shown === undefined) {
      next = withShown(next, key);
      if (!env.covered) {
        next = owe(next, env, key);
      }
    }
  }
  const wanted = next.wanted;
  if (isOpen(env, wanted)) {
    next = { ...next, wanted: undefined };
    const parent = parentOf(env, wanted);
    if (parent === undefined) {
      next = owe(withShown(next, wanted), env, wanted);
    } else if (parent === next.shown) {
      next = owe(next, env, wanted);
    }
  }
  return next;
};

/**
 * The desktop reports `key` has the keyboard. It shows nothing: a window that
 * is not shown, or any window while the shell covers them, gives the keyboard
 * back. A report for a window not open yet waits until it is listed. The
 * desktop answers focus requests in order, so a report of a request that a
 * later one replaced is its late echo, and changes nothing.
 */
export const reported = (single: Single, env: Env, key: string | undefined): Single => {
  if (key === single.reported) {
    return single;
  }
  if (key === undefined) {
    return { ...single, reported: key };
  }
  if (!isOpen(env, key)) {
    return single;
  }
  const at = single.asked.indexOf(key);
  if (at !== -1 && at < single.asked.length - 1) {
    return { ...single, reported: key, asked: single.asked.slice(at + 1) };
  }
  const heard = { ...single, reported: key, asked: [] };
  if (env.covered) {
    return key === single.shown ? heard : owe(heard, env, undefined);
  }
  if (isShowing(single, env, key)) {
    return { ...heard, owed: [...heard.owed, { kind: "release" }] };
  }
  return owe(heard, env, single.shown);
};

/**
 * One step on new inputs: the windows as they are, then the focus report.
 * A window that opens is placed before its report is read.
 */
export const stepped = (single: Single, env: Env, focused: string | undefined, now: number): Single =>
  normalized(reported(normalized(single, env, now), env, focused), env, now);

/** `action` applied and made whole. */
export const acted = <A extends unknown[]>(
  single: Single,
  env: Env,
  now: number,
  action: (single: Single, env: Env, ...args: A) => Single,
  ...args: A
): Single => normalized(action(single, env, ...args), env, now);

/** Show `key` and give it the keyboard; a float shows over its parent. */
export const show = (single: Single, env: Env, key: string): Single =>
  isOpen(env, key) ? owe(withShown(single, showing(env, key)), env, key) : single;

/** Give the keyboard back to the shown window, or to the shell when none shows. */
export const refocus = (single: Single, env: Env): Single =>
  owe(single, env, isOpen(env, single.shown) ? single.shown : undefined);

/** A page took the keyboard, as a click gives it: one that does not show gives it back. */
export const tookKeyboard = (single: Single, env: Env, key: string): Single =>
  isShowing(single, env, key) ? single : refocus(single, env);

/** The window a login resumes on: shown, and given the keyboard unless the shell covers the windows. */
export const resumed = (single: Single, env: Env, key: string): Single =>
  !isOpen(env, key) ? single : env.covered ? withShown(single, showing(env, key)) : show(single, env, key);

/**
 * Whether `key` is of the process that has the keyboard in the shown window.
 * Not while the desktop still owes an answer about another window: the user
 * went there after the app asked.
 */
const isHandover = (single: Single, env: Env, key: string): boolean => {
  const { reported } = single;
  if (env.covered || reported === undefined || !isShowing(single, env, reported)) {
    return false;
  }
  const [from, to] = [env.natives.get(reported), env.natives.get(key)];
  return (
    from !== undefined && to !== undefined && sameProcess(from, to) && single.asked.every((asked) => asked === reported)
  );
};

/**
 * A window asks for the keyboard. The shown window, or a float over it, gets
 * it. A hidden one shows only when the app in front asks for another of its own
 * windows, as Waydroid does when Android brings another app to its front:
 * Android gives touches to its own front app, whichever the phone shows.
 */
export const requested = (single: Single, env: Env, key: string): Single =>
  isOpen(env, key) && isShowing(single, env, key)
    ? owe(single, env, key)
    : isHandover(single, env, key)
      ? show(single, env, key)
      : single;

/**
 * Show another window, as a swipe from the side does: left, the one shown
 * before; right, the one shown longest ago. Right again and again goes
 * through every window; left goes back.
 */
export const move = (single: Single, env: Env, direction: Direction): Single => {
  const others = single.order.filter((key) => key !== single.shown && parentOf(env, key) === undefined);
  const key = direction === "left" ? others[0] : direction === "right" ? others.at(-1) : undefined;
  return key === undefined ? single : show(single, env, key);
};

/** Show nothing: the shell takes the keyboard. */
export const hide = (single: Single, env: Env, key = single.shown): Single =>
  key !== undefined && key === single.shown ? owe(withShown(single, undefined), env, undefined) : single;

/** `key` is shown once it opens. */
export const want = (single: Single, _env: Env, key: string): Single => ({ ...single, wanted: key });

/** The open window of the shell's own app `kind` at `start`, if any: a phone keeps one per app, as Android does. */
export const ownToReuse = (
  own: readonly { readonly key: string; readonly kind: string; readonly start: string }[],
  kind: string,
  start: string,
): string | undefined => own.find((each) => each.kind === kind && each.start === start)?.key;

/** A page the shell opens again, which is not shown when it opens. */
export const quieted = (single: Single, _env: Env, key: string): Single => ({
  ...single,
  quiet: [...single.quiet, key],
});

/**
 * The last session's windows, in its order, first; the rest after them. A
 * window not open yet, as a native window the desktop tells of only after the
 * shell starts, takes its place when it opens.
 */
export const restored = (single: Single, env: Env, keys: readonly string[]): Single => ({
  ...single,
  order: [...new Set([...keys, ...single.order])],
  remembered: keys.every((key) => isOpen(env, key)) ? [] : keys,
});

/** A window's key is now `to`, wherever `from` was. */
export const renamed = (single: Single, _env: Env, from: string, to: string): Single => {
  if (from === to) {
    return single;
  }
  const rename = (key: string) => (key === from ? to : key);
  // `to` may be listed already: it keeps its first place.
  const renameAll = (keys: readonly string[]) => [...new Set(keys.map(rename))];
  const renameMaybe = (key: string | undefined) => (key === undefined ? undefined : rename(key));
  return {
    ...single,
    order: renameAll(single.order),
    shown: renameMaybe(single.shown),
    known: renameAll(single.known),
    asked: renameAll(single.asked),
    wanted: renameMaybe(single.wanted),
    quiet: renameAll(single.quiet),
    fullscreen: renameAll(single.fullscreen),
    owed: single.owed.map((owed) => (owed.kind === "focus" ? { ...owed, key: rename(owed.key) } : owed)),
  };
};

export const setFullscreen = (single: Single, _env: Env, key: string, on: boolean): Single =>
  single.fullscreen.includes(key) === on
    ? single
    : { ...single, fullscreen: on ? [...single.fullscreen, key] : single.fullscreen.filter((each) => each !== key) };

/** Fill the whole screen with the shown window, or give it back the room. */
export const toggleFullscreen = (single: Single, env: Env): Single =>
  single.shown === undefined
    ? single
    : setFullscreen(single, env, single.shown, !single.fullscreen.includes(single.shown));

/** `items` in `order`: the window shown last first; the rest keep their order after them. */
export const recentFirst = <T extends { readonly key: string }>(items: readonly T[], single: Single): T[] => {
  const rank = (key: string) => {
    const at = single.order.indexOf(key);
    return at === -1 ? single.order.length : at;
  };
  return items
    .map((item, at) => ({ item, at }))
    .sort((one, other) => rank(one.item.key) - rank(other.item.key) || one.at - other.at)
    .map(({ item }) => item);
};

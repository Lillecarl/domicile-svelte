// What the phone shows over its apps: home, Recents, the keypad, the
// extensions, a network's sign-in page, and the two sheets a finger pulls.

import { FLING_SPEED } from "./pull";

/** What pulls a sheet: a finger in from the screen's edge, or one on the sheet itself. */
export type Holder = "edge" | "touch";

/** A sheet a finger pulls: the notification center down, the drawer up. */
export type Sheet = {
  /** How far out, from 0 to 1. */
  pull: number;
  /** The finger that holds it. Only its moves count, so two fingers never fight over one sheet. */
  holder: Holder | undefined;
  /** The pull where that finger took it. */
  from: number;
};

/** A desktop report. */
export type Report = {
  /** How many windows are open; `undefined` until the layout mounts. */
  windows: number | undefined;
  /** The native window with the keyboard. */
  focus: unknown;
  /** The window the layout shows; none once it closes. */
  shown?: string | undefined;
};

/** What shows under the overlays: the apps, or home over them; they keep running. */
export type Base = "app" | "home";

/**
 * What covers the base, one at a time: the running apps as cards, the
 * browser extensions that Home held opens, the sign-in page of a captive
 * portal, or the T9 keypad, which only home shows.
 */
export type Over = "none" | "recents" | "extensions" | "sign-in" | "t9";

export type Layers = {
  base: Base;
  over: Over;
  /** The notification center. */
  shade: Sheet;
  drawer: Sheet;
  /** Whether the nav bar's key shows the keyboard to a native window. */
  keys: boolean;
  /** Until the windows a login restores are in, a new window stays behind home. */
  restoring: boolean;
  /** The number of the latest launch. */
  launch: number;
  /** Whether that launch waits for its window to hide home. Anything the user does ends the wait. */
  waiting: boolean;
  /** The last report, to tell a change from a repeat. */
  report: Report;
};

const shut: Sheet = { pull: 0, holder: undefined, from: 0 };

export const initialLayers: Layers = {
  base: "home",
  over: "none",
  shade: shut,
  drawer: shut,
  keys: false,
  restoring: true,
  launch: 0,
  waiting: false,
  report: { windows: undefined, focus: undefined },
};

/** What a layout shows, as flags for the components. */
export const viewOf = (layers: Layers) => ({
  home: layers.base === "home",
  recents: layers.over === "recents",
  t9: layers.over === "t9",
  extensions: layers.over === "extensions",
  signIn: layers.over === "sign-in",
});

/** Who has the phone's keys: the shell while anything of its own shows over the apps, else the app. */
export type KeysTo = "shell" | "app";

export const keysOf = (layers: Layers): KeysTo =>
  layers.base === "app" && layers.over === "none" && layers.shade.pull === 0 && layers.drawer.pull === 0
    ? "app"
    : "shell";

/** Broken rules, empty for a sound value. Tests check every reducer keeps it sound. */
export const problemsOf = (layers: Layers): string[] => [
  ...(layers.over === "t9" && layers.base !== "home" ? ["the keypad shows without home"] : []),
  ...(layers.shade.pull < 0 || layers.shade.pull > 1 ? ["shade pull out of range"] : []),
  ...(layers.drawer.pull < 0 || layers.drawer.pull > 1 ? ["drawer pull out of range"] : []),
  ...[layers.shade, layers.drawer]
    .filter((sheet) => sheet.holder === undefined && sheet.from !== sheet.pull)
    .map(() => "a sheet no finger holds remembers another pull"),
];

const pulled = (sheet: Sheet, pull: number): Sheet =>
  sheet.pull === pull ? sheet : { ...sheet, pull, from: sheet.holder === undefined ? pull : sheet.from };
const settled = (sheet: Sheet): Sheet => (sheet.pull === 0 && sheet.holder === undefined ? sheet : shut);

/**
 * `layers` with `next`, kept sound: the keypad goes with home. Answers the
 * same value when nothing changes.
 */
const changed = (layers: Layers, next: Partial<Layers>): Layers => {
  const merged = { ...layers, ...next };
  const sound = merged.over === "t9" && merged.base !== "home" ? { ...merged, over: "none" as const } : merged;
  return (Object.keys(sound) as (keyof Layers)[]).every((key) => layers[key] === sound[key]) ? layers : sound;
};

/** A step the user took: a launch still waiting for its window no longer hides home when it comes. */
const acted = (layers: Layers, next: Partial<Layers>): Layers => changed(layers, { waiting: false, ...next });

/** `over` closed, if it is what shows. */
const without = (layers: Layers, over: Over): Over => (layers.over === over ? "none" : layers.over);

/**
 * With no window left, or none shown, home shows. A window opened from outside, such as a
 * link from an app, comes to the front; a focus change hides the keys.
 */
export const reported = (layers: Layers, report: Report): Layers => {
  const before = layers.report;
  if (before.windows === report.windows && before.focus === report.focus && before.shown === report.shown) {
    return layers;
  }
  let next: Layers = { ...layers, report };
  if (report.focus !== before.focus) {
    next = { ...next, keys: false };
  }
  if ((report.windows === 0 && before.windows !== 0) || (report.shown === undefined && before.shown !== undefined)) {
    next = changed(next, { base: "home" });
  } else if (!layers.restoring && (report.windows ?? 0) > (before.windows ?? 0)) {
    next = changed(next, {
      drawer: pulled(next.drawer, 0),
      base: "app",
      over: layers.over === "extensions" ? "extensions" : "none",
      waiting: false,
    });
  }
  return next;
};

/** The windows a login restores are in. */
export const restored = (layers: Layers): Layers => changed(layers, { restoring: false });

/**
 * Home stays up until the launched app's window arrives (reported). An app
 * that only raises a window it has open opens none, so home goes after a
 * while regardless: waitedOut. A launch also ends the restore: what opens
 * now is the user's.
 */
export const launched = (layers: Layers): Layers => ({
  ...layers,
  launch: layers.launch + 1,
  waiting: true,
  restoring: false,
});

export const waitedOut = (layers: Layers, launch: number): Layers =>
  layers.waiting && layers.launch === launch ? changed(layers, { base: "app", waiting: false }) : layers;

/** An item runs: what covers the apps goes. */
export const ran = (layers: Layers): Layers =>
  launched(
    changed(layers, {
      drawer: pulled(layers.drawer, 0),
      over: layers.over === "recents" || layers.over === "t9" ? "none" : layers.over,
    }),
  );

/** An app runs from the keypad. */
export const ranAt = (layers: Layers): Layers => launched(changed(layers, { over: without(layers, "t9") }));

/** Home pressed: everything over home goes. */
export const homed = (layers: Layers): Layers =>
  acted(layers, {
    shade: pulled(layers.shade, 0),
    drawer: pulled(layers.drawer, 0),
    keys: false,
    over: "none",
    base: "home",
  });

export const recentsToggled = (layers: Layers): Layers =>
  acted(layers, {
    shade: pulled(layers.shade, 0),
    drawer: pulled(layers.drawer, 0),
    over: layers.over === "recents" ? "none" : "recents",
  });

/** Home held. */
export const extensionsShown = (layers: Layers): Layers =>
  acted(layers, { shade: pulled(layers.shade, 0), drawer: pulled(layers.drawer, 0), over: "extensions" });

export const extensionsShut = (layers: Layers): Layers => changed(layers, { over: without(layers, "extensions") });

/** The network's sign-in page, from its notification. */
export const signInShown = (layers: Layers): Layers =>
  acted(layers, { shade: pulled(layers.shade, 0), drawer: pulled(layers.drawer, 0), over: "sign-in" });

export const signInShut = (layers: Layers): Layers => changed(layers, { over: without(layers, "sign-in") });

export const appShown = (layers: Layers): Layers => acted(layers, { over: "none", base: "app" });

/** Every window closed from Recents. */
export const allClosed = (layers: Layers): Layers => acted(layers, { over: "none", base: "home" });

/** A call rings in: everything goes, and Phone comes up. */
export const rang = (layers: Layers): Layers =>
  acted(layers, { shade: pulled(layers.shade, 0), drawer: pulled(layers.drawer, 0), over: "none", base: "app" });

/** The keypad opens over home. */
export const keypadShown = (layers: Layers): Layers => acted(layers, { base: "home", over: "t9" });
export const keypadShut = (layers: Layers): Layers => changed(layers, { over: without(layers, "t9") });
export const keysToggled = (layers: Layers): Layers => ({ ...layers, keys: !layers.keys });
export const shadeShown = (layers: Layers): Layers => acted(layers, { shade: pulled(layers.shade, 1) });
export const shadeShut = (layers: Layers): Layers => changed(layers, { shade: pulled(layers.shade, 0) });
export const drawerShown = (layers: Layers): Layers => acted(layers, { drawer: pulled(layers.drawer, 1) });
export const drawerShut = (layers: Layers): Layers => changed(layers, { drawer: pulled(layers.drawer, 0) });

/**
 * The desk locked: the sheets settle shut, a finger's pull among them, whose
 * end the lock screen may swallow; what covered the base goes.
 */
export const locked = (layers: Layers): Layers =>
  changed(layers, { shade: settled(layers.shade), drawer: settled(layers.drawer), over: "none", keys: false });

/** What Back closed, which the caller finishes on the desktop. */
export type Backed = "shade" | "drawer" | "recents" | "t9" | "extensions" | "sign-in" | "keyboard" | "app" | "nothing";

/** Back closes what is over the app first, as Android's does. */
export const backed = (layers: Layers, keyboardShown: boolean): [Backed, Layers] => {
  if (layers.shade.pull > 0) {
    return ["shade", shadeShut(layers)];
  }
  if (layers.drawer.pull > 0) {
    return ["drawer", drawerShut(layers)];
  }
  switch (layers.over) {
    case "recents":
    case "t9":
    case "extensions":
    case "sign-in":
      return [layers.over, changed(layers, { over: "none" })];
    case "none":
      return keyboardShown
        ? ["keyboard", changed(layers, { keys: false })]
        : layers.base === "home"
          ? ["nothing", layers]
          : ["app", layers];
  }
};

/** The part of an edge swipe a sheet follows; `speed` as in pull.ts. */
export type Swipe = { phase: "begin" | "update" | "end"; dy: number; canceled: boolean; speed?: number };

/**
 * Where a finger lets a sheet go. A fling (FLING_SPEED or faster) carries it
 * to the end it flies toward. Otherwise it goes to the other end once moved
 * past SETTLE of the way from the end it was taken at,
 * back there if not. Measured from that end, so pushing an open sheet shut
 * takes as little as pulling it open.
 */
const SETTLE = 0.3;
const settledAt = (sheet: Sheet, swipe: Swipe, span: number): number => {
  const start = sheet.from >= 0.5 ? 1 : 0;
  const speed = swipe.speed ?? 0;
  if (swipe.canceled) {
    return start;
  }
  if (Math.abs(speed) >= FLING_SPEED) {
    return speed / span > 0 ? 1 : 0;
  }
  return Math.abs(sheet.pull - start) > SETTLE ? 1 - start : start;
};

/**
 * A finger moves a sheet `span` pixels for a full pull, settling at either
 * end. A begin takes the sheet only while no other finger holds it, and only
 * the holder's moves and end count.
 */
const followed = (sheet: Sheet, swipe: Swipe, span: number, by: Holder): Sheet => {
  if (swipe.phase === "begin") {
    return sheet.holder === undefined ? { ...sheet, holder: by, from: sheet.pull } : sheet;
  }
  if (sheet.holder !== by) {
    return sheet;
  }
  if (swipe.phase === "update") {
    return pulled(sheet, Math.min(1, Math.max(0, sheet.pull + swipe.dy / span)));
  }
  const pull = settledAt(sheet, swipe, span);
  return { pull, holder: undefined, from: pull };
};

export const shadeFollowed = (layers: Layers, swipe: Swipe, span: number, by: Holder): Layers => {
  const shade = followed(layers.shade, swipe, span, by);
  return shade === layers.shade ? layers : swipe.phase === "begin" ? acted(layers, { shade }) : { ...layers, shade };
};

/** Up is negative, so a negative span pulls the drawer up. */
export const drawerFollowed = (layers: Layers, swipe: Swipe, span: number, by: Holder): Layers => {
  const drawer = followed(layers.drawer, swipe, span, by);
  return drawer === layers.drawer
    ? layers
    : swipe.phase === "begin"
      ? acted(layers, { drawer })
      : { ...layers, drawer };
};

// What the phone shows over its apps: home, Recents, the keypad, the
// extensions, and the two sheets a finger pulls.

/** A sheet a finger pulls: the notification center down, the drawer up. */
export type Sheet = {
  /** How far out, from 0 to 1. */
  pull: number;
  /** Whether a finger holds it. */
  dragging: boolean;
};

/** A desktop report. */
export type Report = {
  /** How many windows are open; `undefined` until the layout mounts. */
  windows: number | undefined;
  /** The native window with the keyboard. */
  focus: unknown;
};

export type Layers = {
  /** Home shows over the apps; they keep running. */
  home: boolean;
  /** The running apps as cards, over everything but the bars. */
  recents: boolean;
  /** The T9 keypad, over home. */
  t9: boolean;
  /** The browser extensions, which Home held opens. */
  extensions: boolean;
  /** The notification center. */
  shade: Sheet;
  drawer: Sheet;
  /** Whether the nav bar's key shows the keyboard to a native window. */
  keys: boolean;
  /** Until the windows a login restores are in, a new window stays behind home. */
  restoring: boolean;
  /** The number of the latest launch. */
  launch: number;
  /** Whether that launch waits for its window to hide home. */
  waiting: boolean;
  /** The last report, to tell a change from a repeat. */
  report: Report;
};

const shut: Sheet = { pull: 0, dragging: false };

export const initialLayers: Layers = {
  home: true,
  recents: false,
  t9: false,
  extensions: false,
  shade: shut,
  drawer: shut,
  keys: false,
  restoring: true,
  launch: 0,
  waiting: false,
  report: { windows: undefined, focus: undefined },
};

const pulled = (sheet: Sheet, pull: number): Sheet => (sheet.pull === pull ? sheet : { ...sheet, pull });

const changed = (layers: Layers, next: Partial<Layers>): Layers =>
  (Object.keys(next) as (keyof Layers)[]).every((key) => layers[key] === next[key]) ? layers : { ...layers, ...next };

/**
 * With no window left, home shows. A window opened from outside, such as a
 * link from an app, comes to the front; a focus change hides the keys.
 */
export const reported = (layers: Layers, report: Report): Layers => {
  const before = layers.report;
  if (before.windows === report.windows && before.focus === report.focus) {
    return layers;
  }
  let next: Layers = { ...layers, report };
  if (report.focus !== before.focus) {
    next = { ...next, keys: false };
  }
  if (report.windows === 0 && before.windows !== 0) {
    next = { ...next, home: true };
  } else if (!layers.restoring && (report.windows ?? 0) > (before.windows ?? 0)) {
    next = { ...next, drawer: pulled(next.drawer, 0), home: false, recents: false, waiting: false };
  }
  return next;
};

/** The windows a login restores are in. */
export const restored = (layers: Layers): Layers => changed(layers, { restoring: false });

/**
 * Home stays up until the launched app's window arrives (reported). An app
 * that only raises a window it has open opens none, so home goes after a
 * while regardless: waitedOut.
 */
export const launched = (layers: Layers): Layers => ({ ...layers, launch: layers.launch + 1, waiting: true });

export const waitedOut = (layers: Layers, launch: number): Layers =>
  layers.waiting && layers.launch === launch ? { ...layers, home: false, waiting: false } : layers;

/** An item runs: what covers the apps goes. */
export const ran = (layers: Layers): Layers =>
  launched(changed(layers, { drawer: pulled(layers.drawer, 0), recents: false, t9: false }));

/** An app runs from the keypad. */
export const ranAt = (layers: Layers): Layers => launched(changed(layers, { t9: false }));

export const homed = (layers: Layers): Layers =>
  changed(layers, {
    shade: pulled(layers.shade, 0),
    drawer: pulled(layers.drawer, 0),
    keys: false,
    recents: false,
    t9: false,
    home: true,
  });

export const recentsToggled = (layers: Layers): Layers =>
  changed(layers, { shade: pulled(layers.shade, 0), drawer: pulled(layers.drawer, 0), recents: !layers.recents });

/** Home held. */
export const extensionsShown = (layers: Layers): Layers =>
  changed(layers, { shade: pulled(layers.shade, 0), drawer: pulled(layers.drawer, 0), extensions: true });

export const extensionsShut = (layers: Layers): Layers => changed(layers, { extensions: false });

export const appShown = (layers: Layers): Layers => changed(layers, { recents: false, home: false });

/** Every window closed from Recents. */
export const allClosed = (layers: Layers): Layers => changed(layers, { recents: false, home: true });

/** A call rings in: everything goes, and Phone comes up. */
export const rang = (layers: Layers): Layers =>
  changed(layers, {
    shade: pulled(layers.shade, 0),
    drawer: pulled(layers.drawer, 0),
    recents: false,
    t9: false,
    home: false,
  });

export const keypadShown = (layers: Layers): Layers => changed(layers, { t9: true });
export const keypadShut = (layers: Layers): Layers => changed(layers, { t9: false });
export const keysToggled = (layers: Layers): Layers => ({ ...layers, keys: !layers.keys });
export const shadeShown = (layers: Layers): Layers => changed(layers, { shade: pulled(layers.shade, 1) });
export const shadeShut = (layers: Layers): Layers => changed(layers, { shade: pulled(layers.shade, 0) });
export const drawerShown = (layers: Layers): Layers => changed(layers, { drawer: pulled(layers.drawer, 1) });
export const drawerShut = (layers: Layers): Layers => changed(layers, { drawer: pulled(layers.drawer, 0) });

/** What Back closed, which the caller finishes on the desktop. */
export type Backed = "shade" | "drawer" | "recents" | "t9" | "keyboard" | "app" | "nothing";

/** Back closes what is over the app first, as Android's does. */
export const backed = (layers: Layers, keyboardShown: boolean): [Backed, Layers] =>
  layers.shade.pull > 0
    ? ["shade", shadeShut(layers)]
    : layers.drawer.pull > 0
      ? ["drawer", drawerShut(layers)]
      : layers.recents
        ? ["recents", changed(layers, { recents: false })]
        : layers.t9
          ? ["t9", keypadShut(layers)]
          : keyboardShown
            ? ["keyboard", changed(layers, { keys: false })]
            : layers.home
              ? ["nothing", layers]
              : ["app", layers];

/** The part of an edge swipe a sheet follows. */
export type Swipe = { phase: "begin" | "update" | "end"; dy: number; canceled: boolean };

/** A finger moves a sheet `span` pixels for a full pull, settling at either end. */
const followed = (sheet: Sheet, swipe: Swipe, span: number): Sheet =>
  swipe.phase === "begin"
    ? { ...sheet, dragging: true }
    : swipe.phase === "update"
      ? pulled(sheet, Math.min(1, Math.max(0, sheet.pull + swipe.dy / span)))
      : { pull: !swipe.canceled && sheet.pull > 0.3 ? 1 : 0, dragging: false };

export const shadeFollowed = (layers: Layers, swipe: Swipe, span: number): Layers => ({
  ...layers,
  shade: followed(layers.shade, swipe, span),
});

/** Up is negative, so a negative span pulls the drawer up. */
export const drawerFollowed = (layers: Layers, swipe: Swipe, span: number): Layers => ({
  ...layers,
  drawer: followed(layers.drawer, swipe, span),
});

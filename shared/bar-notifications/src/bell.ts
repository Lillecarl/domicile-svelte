import type { Notification } from "@domicile-desktop/sdk/notification";

import type { Grouping } from "./grouping";
import type { Pause } from "./pause";
import { arrivals, keyOf, toasts } from "./toasting";

/** The bell's state: what it has heard, what toasts, and how the history shows. */
export type Bell = {
  /** The last list the desktop reported, to tell arrivals from a repeat. */
  before: readonly Notification[] | undefined;
  /** The toasts up, by {@link keyOf}. */
  up: readonly string[];
  /** Whether the history is open. */
  open: boolean;
  /**
   * The ids of what a private window's page sent, marked so agents never see
   * them. Told on arrival: once the window closes, nothing says it was private.
   */
  fromPrivate: ReadonlySet<number>;
  /** The time of the newest notification read. */
  seen: number;
  pause: Pause | undefined;
  /** Whether the Pause button's lengths are showing. */
  choosing: boolean;
  grouping: Grouping;
};

/** A desktop report, and what decides whether its arrivals toast. */
export type Report = {
  list: readonly Notification[] | undefined;
  locked: boolean;
  /** No toasts now; what arrives is in the history. */
  quiet: boolean;
  /** Whether browser window `id` is private. */
  isPrivate: (id: string) => boolean;
};

export const initialBell = (stored: Pick<Bell, "seen" | "pause" | "grouping">): Bell => ({
  before: undefined,
  up: [],
  open: false,
  fromPrivate: new Set(),
  choosing: false,
  ...stored,
});

const latestOf = (list: readonly Notification[] | undefined): number =>
  Math.max(0, ...(list ?? []).map(({ time }) => time));

/** The history is read while it is open, later arrivals too. */
const read = (bell: Bell): Bell => {
  const latest = latestOf(bell.before);
  return bell.open && latest > bell.seen ? { ...bell, seen: latest } : bell;
};

/** None show while locked, and what arrives then is only in the history. */
export const reported = (bell: Bell, { list, locked, quiet, isPrivate }: Report): Bell => {
  const heard = list === undefined || list === bell.before ? bell : arrived(bell, list, !locked && !quiet, isPrivate);
  return locked && (heard.open || heard.up.length > 0) ? { ...heard, up: [], open: false } : heard;
};

const arrived = (
  bell: Bell,
  list: readonly Notification[],
  toasting: boolean,
  isPrivate: Report["isPrivate"],
): Bell => {
  const fresh = arrivals(bell.before, list);
  const privateIds = fresh
    .filter(({ browserWindow }) => browserWindow !== undefined && isPrivate(browserWindow))
    .map(({ id }) => id);
  return read({
    ...bell,
    before: list,
    fromPrivate: privateIds.length === 0 ? bell.fromPrivate : new Set([...bell.fromPrivate, ...privateIds]),
    up:
      toasting && !bell.open
        ? [...bell.up, ...fresh.filter((each) => toasts(each, bell.pause !== undefined)).map(keyOf)]
        : bell.up,
  });
};

/** The history opened, which takes the toasts down, or closed. */
export const toggled = (bell: Bell): Bell => (bell.open ? shut(bell) : read({ ...bell, open: true, up: [] }));

export const shut = (bell: Bell): Bell => ({ ...bell, open: false });

export const hidden = (bell: Bell, key: string): Bell => ({ ...bell, up: bell.up.filter((each) => each !== key) });

export const grouped = (bell: Bell, grouping: Grouping): Bell => ({ ...bell, grouping });

export const choosingToggled = (bell: Bell): Bell => ({ ...bell, choosing: !bell.choosing });

export const pausedAs = (bell: Bell, pause: Pause | undefined): Bell => ({ ...bell, pause, choosing: false });

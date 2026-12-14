import type { Notification } from "@domicile-desktop/sdk/notification";

import type { Grouping } from "./grouping";
import type { Pause } from "./pause";
import { headHidden, type Heads, heardHeads, initialHeads } from "./toasting";

/** The bell's state: its toasts, and how the history shows. */
export type Bell = Heads & {
  /** Whether the history is open. */
  open: boolean;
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
  ...initialHeads,
  open: false,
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
  const heard = heardHeads(bell, {
    list,
    toasting: !locked && !quiet && !bell.open,
    down: locked,
    paused: bell.pause !== undefined,
    isPrivate,
  });
  const seen = heard === bell ? bell : read(heard);
  return locked && seen.open ? { ...seen, open: false } : seen;
};

/** The history opened, which takes the toasts down, or closed. */
export const toggled = (bell: Bell): Bell => (bell.open ? shut(bell) : read({ ...bell, open: true, up: [] }));

export const shut = (bell: Bell): Bell => ({ ...bell, open: false });

export const hidden = (bell: Bell, key: string): Bell => headHidden(bell, key);

export const grouped = (bell: Bell, grouping: Grouping): Bell => ({ ...bell, grouping });

export const choosingToggled = (bell: Bell): Bell => ({ ...bell, choosing: !bell.choosing });

export const pausedAs = (bell: Bell, pause: Pause | undefined): Bell => ({ ...bell, pause, choosing: false });

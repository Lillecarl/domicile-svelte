import type { Notification } from "@domicile-desktop/sdk/notification";

type Stamp = Pick<Notification, "id" | "time">;

/** Tells a replaced notification, which keeps its id, from the one before it. */
export const keyOf = ({ id, time }: Stamp): string => `${id}:${time}`;

/** What is new in `now`, replaced ones included. The first list is history, so nothing in it is. */
export const arrivals = <Item extends Stamp>(before: readonly Stamp[] | undefined, now: readonly Item[]): Item[] => {
  if (before === undefined) {
    return [];
  }
  const known = new Set(before.map(keyOf));
  return now.filter((each) => !known.has(keyOf(each)));
};

const DEFAULT_MS = 6000;
const SHORTEST_MS = 2000;

/** How long a toast stays up; `undefined` is until it is dismissed. */
export const toastMs = ({ timeoutMs, urgency }: Pick<Notification, "timeoutMs" | "urgency">): number | undefined =>
  urgency === "critical" || timeoutMs === 0 ? undefined : Math.max(SHORTEST_MS, timeoutMs ?? DEFAULT_MS);

/** Whether a toast is shown at all. */
export const toasts = ({ urgency }: Pick<Notification, "urgency">, paused: boolean): boolean =>
  !paused || urgency === "critical";

export const unread = (list: readonly Stamp[], seen: number): number => list.filter(({ time }) => time > seen).length;

/** The toasts: what the desktop reported last, which toasts are up, and what came from private windows. */
export type Heads = {
  /** The last list the desktop reported, to tell arrivals from a repeat. */
  before: readonly Notification[] | undefined;
  /** The toasts up, by {@link keyOf}. */
  up: readonly string[];
  /**
   * The ids of what a private window's page sent, marked so agents never see
   * them. Told on arrival: once the window closes, nothing says it was private.
   */
  fromPrivate: ReadonlySet<number>;
};

export const initialHeads: Heads = { before: undefined, up: [], fromPrivate: new Set() };

/** A desktop report, and what the shell decides about its arrivals. */
export type HeadsReport = {
  list: readonly Notification[] | undefined;
  /** Arrivals toast now; otherwise they are only in the history. */
  toasting: boolean;
  /** Take every toast down, as the lock does. */
  down: boolean;
  /** Only critical arrivals toast. */
  paused: boolean;
  /** Whether browser window `id` is private. */
  isPrivate: (id: string) => boolean;
};

/** `heads` once the desktop reported `list`: the same list again changes nothing. */
export const heardHeads = <H extends Heads>(heads: H, { list, toasting, down, paused, isPrivate }: HeadsReport): H => {
  let next = heads;
  if (list !== undefined && list !== heads.before) {
    const fresh = arrivals(heads.before, list);
    const privateIds = fresh
      .filter(({ browserWindow }) => browserWindow !== undefined && isPrivate(browserWindow))
      .map(({ id }) => id);
    next = {
      ...heads,
      before: list,
      fromPrivate: privateIds.length === 0 ? heads.fromPrivate : new Set([...heads.fromPrivate, ...privateIds]),
      up: toasting ? [...heads.up, ...fresh.filter((each) => toasts(each, paused)).map(keyOf)] : heads.up,
    };
  }
  return down && next.up.length > 0 ? { ...next, up: [] } : next;
};

/** The toast `key` went: it expired, or was hidden or pressed. */
export const headHidden = <H extends Heads>(heads: H, key: string): H => ({
  ...heads,
  up: heads.up.filter((each) => each !== key),
});

/** The notifications whose toasts are up, newest first, at most `most`. */
export const upOf = (heads: Heads, most: number): Notification[] =>
  (heads.before ?? [])
    .toReversed()
    .filter((each) => heads.up.includes(keyOf(each)))
    .slice(0, most);

const clockOf = (at: Date): string =>
  at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const dayOf = (at: Date): number => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();

/**
 * "now", "5 min", "3 h"; older, "yesterday 13:00", a weekday and the time
 * within the week, or the date and the time. A bare date said neither how
 * long ago nor when that day.
 */
export const ago = (time: number, now: Date): string => {
  const minutes = Math.floor((now.getTime() - time) / 60_000);
  if (minutes < 1) {
    return "now";
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  if (minutes < 24 * 60) {
    return `${Math.floor(minutes / 60)} h`;
  }
  const then = new Date(time);
  const days = Math.round((dayOf(now) - dayOf(then)) / 86_400_000);
  if (days <= 1) {
    return `yesterday ${clockOf(then)}`;
  }
  if (days < 7) {
    return `${then.toLocaleDateString([], { weekday: "short" })} ${clockOf(then)}`;
  }
  return `${then.toLocaleDateString([], { day: "numeric", month: "short" })} ${clockOf(then)}`;
};

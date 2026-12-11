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

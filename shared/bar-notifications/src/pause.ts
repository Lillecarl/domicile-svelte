/**
 * Pausing notifications: no toasts but critical ones, for an hour, until the
 * next morning or until resumed. Ported from manganese's pause.ts.
 */

/** How long a pause lasts, as the drawer's Pause menu offers it. */
export type PauseLength = "hour" | "morning" | "resumed";

/** A pause until `until`, in ms since the epoch, or until resumed. */
export type Pause = { until: number | undefined };

const HOUR_MS = 3_600_000;

/** The hour a pause until tomorrow ends. */
const MORNING_HOUR = 8;

/** When a pause of `length` started at `now` ends; `undefined` when resumed by hand. */
export const pauseEnd = (length: PauseLength, now: number): number | undefined => {
  switch (length) {
    case "hour":
      return now + HOUR_MS;
    case "morning": {
      const today = new Date(now);
      return new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, MORNING_HOUR).getTime();
    }
    case "resumed":
      return undefined;
  }
};

/** Whether `pause` holds toasts back at `now`. */
export const pauseHolds = (pause: Pause | undefined, now: number): boolean =>
  pause !== undefined && (pause.until === undefined || now < pause.until);

/** What the drawer says while `pause` holds at `now`. */
export const pausedFor = ({ until }: Pause, now: number): string => {
  if (until === undefined) {
    return "Paused";
  }
  const end = new Date(until);
  const time = end.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return end.toDateString() === new Date(now).toDateString()
    ? `Paused until ${time}`
    : `Paused until tomorrow, ${time}`;
};

/**
 * A stored pause: its end in ms, or empty for until resumed, which is also
 * what a pause stored before pauses had lengths reads as.
 */
export const readPause = (stored: string | null): Pause | undefined => {
  if (stored === null) {
    return undefined;
  }
  if (stored === "") {
    return { until: undefined };
  }
  const until = Number(stored);
  return Number.isFinite(until) ? { until } : undefined;
};

/** `pause` as {@link readPause} reads it. */
export const writePause = ({ until }: Pause): string => (until === undefined ? "" : String(until));

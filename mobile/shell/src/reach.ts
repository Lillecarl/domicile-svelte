/**
 * Whether calls reach this phone. On a network that carries calls over IMS
 * alone, a phone whose imsd is down stays on the network, and its callers get
 * voicemail: nothing else on the phone tells of it.
 */

/** One moment on both clocks: the time of day, and `performance.now()`, which nothing sets. */
export type Moment = { readonly time: number; readonly tick: number };

/** What is known of imsd's registration. */
export type Reach = {
  /** When imsd was last known to be registered, to the hour while it is. */
  readonly registeredAt?: number;
  readonly registered: boolean;
  /** Since when it is not, though the phone has a network. */
  readonly downSince?: Moment;
};

const MINUTE = 60_000;
/** A crashed imsd starts again after two minutes, and then registers. */
export const PATIENCE = 3 * MINUTE;
const HOUR = 60 * MINUTE;
/** An imsd that has not registered for this long is one the phone does without. */
const REMEMBERED = 24 * HOUR;

/** `at`, for when it was registered until now; else when it last was. */
const lastOf = ({ registered, registeredAt }: Reach, { time }: Moment): Pick<Reach, "registeredAt"> =>
  registered ? { registeredAt: time } : registeredAt === undefined ? {} : { registeredAt };

/** imsd is registered. The same value while it was, but once an hour. */
export const reached = (reach: Reach, { time }: Moment): Reach =>
  reach.registered && time - (reach.registeredAt ?? 0) < HOUR ? reach : { registeredAt: time, registered: true };

/** imsd is gone, or not registered on a phone that has a network. */
export const lost = (reach: Reach, at: Moment): Reach =>
  reach.downSince === undefined ? { ...lastOf(reach, at), registered: false, downSince: at } : reach;

/** The phone has no network, which its signal icon says. */
export const offNetwork = (reach: Reach, at: Moment): Reach =>
  reach.registered || reach.downSince !== undefined ? { ...lastOf(reach, at), registered: false } : reach;

/**
 * Whether to warn that calls do not reach this phone. The wait is in ticks: a
 * phone that starts with a wrong time of day would else warn as it is set right.
 */
export const unreachable = ({ registeredAt, downSince }: Reach, now: Moment): boolean =>
  registeredAt !== undefined &&
  downSince !== undefined &&
  now.tick - downSince.tick >= PATIENCE &&
  now.time - registeredAt < REMEMBERED;

/** What was kept in storage: when imsd was last registered. */
export const readReach = (kept: string | null): Reach => {
  const at = Number(kept ?? "");
  return { registered: false, ...(at > 0 ? { registeredAt: at } : {}) };
};

export const UNREACHABLE = {
  app: "Phone",
  summary: "Calls can't reach this phone",
  body: "Its calling service is not connected, so callers get voicemail.",
} as const;

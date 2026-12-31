/**
 * Whether calls reach this phone. On a network that carries calls over IMS
 * alone, a phone whose imsd is down stays on the network, and its callers get
 * voicemail: nothing else on the phone tells of it.
 */

/** What is known of imsd's registration. */
export type Reach = {
  /** When imsd was last known to be registered, to the hour while it is. */
  readonly registeredAt?: number;
  readonly registered: boolean;
  /** Since when it is not, though the phone has a network. */
  readonly downSince?: number;
};

const MINUTE = 60_000;
/** A crashed imsd starts again after two minutes, and then registers. */
export const PATIENCE = 3 * MINUTE;
const HOUR = 60 * MINUTE;
/** An imsd that has not registered for this long is one the phone does without. */
const REMEMBERED = 24 * HOUR;

/** `at`, for when it was registered until now; else when it last was. */
const lastOf = ({ registered, registeredAt }: Reach, at: number): Pick<Reach, "registeredAt"> =>
  registered ? { registeredAt: at } : registeredAt === undefined ? {} : { registeredAt };

/** imsd is registered. The same value while it was, but once an hour. */
export const reached = (reach: Reach, at: number): Reach =>
  reach.registered && at - (reach.registeredAt ?? 0) < HOUR ? reach : { registeredAt: at, registered: true };

/** imsd is gone, or not registered on a phone that has a network. */
export const lost = (reach: Reach, at: number): Reach =>
  reach.downSince === undefined ? { ...lastOf(reach, at), registered: false, downSince: at } : reach;

/** The phone has no network, which its signal icon says. */
export const offNetwork = (reach: Reach, at: number): Reach =>
  reach.registered || reach.downSince !== undefined ? { ...lastOf(reach, at), registered: false } : reach;

/** Whether to warn that calls do not reach this phone. */
export const unreachable = ({ registeredAt, downSince }: Reach, now: number): boolean =>
  registeredAt !== undefined &&
  downSince !== undefined &&
  now - downSince >= PATIENCE &&
  now - registeredAt < REMEMBERED;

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

/**
 * Following calls from their first sight to their entry in the call log.
 * The Phone app does it while it is open. The shell does it for the calls
 * that end with no Phone window, as on a locked phone, which starts no app.
 */
import { type CallRecord, recordOf } from "./logs";
import { type Call, CallState, isLive } from "./mm";

export type Followed = {
  readonly startedAt: Date;
  readonly answeredAt: Date | undefined;
  /** Whether this phone hung up on it while it rang. */
  readonly declined: boolean;
  /** As last seen: imsd forgets a call as it ends, before a read sees it terminated. */
  readonly last: Call;
};

/** The calls that are live, by {@link callKey}. */
export type Following = ReadonlyMap<string, Followed>;

/** What tells a call from another: ModemManager's and imsd's names could be the same. */
export const callKey = ({ line, path }: Pick<Call, "line" | "path">): string => `${line}:${path}`;

export type Ended = { readonly call: Call; readonly record: CallRecord };

/**
 * `following` after `calls` was read, and the calls that ended since: seen to
 * end, or gone. A call first seen as it ended is not followed: there is
 * nothing true to log of it.
 */
export const follow = (
  following: Following,
  calls: readonly Call[],
  now: Date,
): { readonly following: Following; readonly ended: readonly Ended[] } => {
  const read = new Map(calls.map((call) => [callKey(call), call]));
  const live = calls.filter(isLive).map((call): [string, Followed] => {
    const key = callKey(call);
    const before = following.get(key);
    return [
      key,
      {
        startedAt: before?.startedAt ?? now,
        answeredAt: before?.answeredAt ?? (call.state === CallState.Active ? now : undefined),
        declined: before?.declined ?? false,
        last: call,
      },
    ];
  });
  const still = new Map(live);
  const ended = [...following]
    .filter(([key]) => !still.has(key))
    .map(([key, { startedAt, answeredAt, declined, last }]) => {
      const call = read.get(key) ?? last;
      return { call, record: recordOf(call, startedAt, answeredAt, now, declined) };
    });
  return { following: still, ended };
};

/** `following` where this phone hangs up on `call`: one that still rings is declined. */
export const hungUp = (following: Following, call: Call): Following => {
  const followed = following.get(callKey(call));
  return followed === undefined || call.state !== CallState.RingingIn
    ? following
    : new Map([...following, [callKey(call), { ...followed, declined: true }]]);
};

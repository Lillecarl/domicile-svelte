import { type Call, CallState } from "@domicile-svelte/modem";

/** The calls ringing in now, by ModemManager path. */
export const ringingIn = (calls: readonly Call[]): Set<string> =>
  new Set(calls.filter(({ state }) => state === CallState.RingingIn).map(({ path }) => path));

/** Whether `now` holds a ringing call `before` did not: one to answer. */
export const newRing = (before: ReadonlySet<string>, now: ReadonlySet<string>): boolean =>
  [...now].some((path) => !before.has(path));

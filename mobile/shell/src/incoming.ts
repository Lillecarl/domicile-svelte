import { type Call, CallState, type Contact, isReceived, numberKey, type Sms } from "@domicile-svelte/modem";

/** Texts come in whole that `seen` has not had yet. */
export const newTexts = (seen: ReadonlySet<string>, texts: readonly Sms[]): Sms[] =>
  texts.filter((text) => isReceived(text) && !seen.has(text.path));

/** A sender's name from the contacts, or the number as it came. */
export const senderOf = (number: string, contacts: readonly Contact[]): string =>
  contacts.find(({ numbers }) => numbers.some((each) => numberKey(each) === numberKey(number)))?.name ?? number;

/** The calls ringing in now, by ModemManager path. */
export const ringingIn = (calls: readonly Call[]): Set<string> =>
  new Set(calls.filter(({ state }) => state === CallState.RingingIn).map(({ path }) => path));

/** Whether a call is dialing, answered or held: the volume keys change its level. */
export const inCall = (calls: readonly Call[]): boolean =>
  calls.some(({ state }) =>
    [CallState.Dialing, CallState.RingingOut, CallState.Active, CallState.Held].includes(state),
  );

/** Whether `now` holds a ringing call `before` did not: one to answer. */
export const newRing = (before: ReadonlySet<string>, now: ReadonlySet<string>): boolean =>
  [...now].some((path) => !before.has(path));

/** The call a lock screen shows: one ringing in first, else one in progress. */
export const shownOverLock = (calls: readonly Call[]): Call | undefined =>
  calls.find(({ state }) => state === CallState.RingingIn) ?? calls.find((each) => inCall([each]));

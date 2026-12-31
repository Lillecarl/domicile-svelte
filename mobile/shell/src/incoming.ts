import {
  type Call,
  CallState,
  comesIn,
  type Contact,
  foremost,
  isReceived,
  numberKey,
  type Sms,
} from "@domicile-svelte/modem";

/**
 * What tells a text from another. Not its ModemManager path: the numbers in
 * those start again when ModemManager does, so a new text can have an old
 * one's path, and an old text a new path.
 */
export const textKey = ({ number, timestamp, text }: Sms): string => JSON.stringify([number, timestamp, text]);

/** Texts come in whole whose {@link textKey} `seen` has not had yet. */
export const newTexts = (seen: ReadonlySet<string>, texts: readonly Sms[]): Sms[] =>
  texts.filter((text) => isReceived(text) && !seen.has(textKey(text)));

/** A sender's name from the contacts, or the number as it came. */
export const senderOf = (number: string, contacts: readonly Contact[]): string =>
  contacts.find(({ numbers }) => numbers.some((each) => numberKey(each) === numberKey(number)))?.name ?? number;

/** The calls that wait for an answer now, by ModemManager path: ringing in, or behind a call that is on. */
export const ringingIn = (calls: readonly Call[]): Set<string> =>
  new Set(calls.filter(comesIn).map(({ path }) => path));

/** Whether a call is dialing, answered or held: the volume keys change its level. */
export const inCall = (calls: readonly Call[]): boolean =>
  calls.some(({ state }) =>
    [CallState.Dialing, CallState.RingingOut, CallState.Active, CallState.Held].includes(state),
  );

/** Whether `now` holds a ringing call `before` did not: one to answer. */
export const newRing = (before: ReadonlySet<string>, now: ReadonlySet<string>): boolean =>
  [...now].some((path) => !before.has(path));

/** The call a lock screen shows: one that comes in first, else one in progress. */
export const shownOverLock = (calls: readonly Call[]): Call | undefined =>
  foremost(calls.filter((each) => comesIn(each) || inCall([each])));

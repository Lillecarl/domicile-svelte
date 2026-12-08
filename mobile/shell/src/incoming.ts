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

/** Whether `now` holds a ringing call `before` did not: one to answer. */
export const newRing = (before: ReadonlySet<string>, now: ReadonlySet<string>): boolean =>
  [...now].some((path) => !before.has(path));

/**
 * T9: each keypad digit stands for its letters, so 52726 finds "Kärnan".
 * Apps match by name, contacts by name or by any part of a number.
 */
import { type Contact, dialable } from "@domicile-svelte/modem";

const LETTERS: Readonly<Record<string, string>> = {
  "2": "abc",
  "3": "def",
  "4": "ghi",
  "5": "jkl",
  "6": "mno",
  "7": "pqrs",
  "8": "tuv",
  "9": "wxyz",
};

/** The keypad's keys and their letters, in keypad order. */
export const KEYPAD: readonly (readonly [string, string])[] = [
  ["1", ""],
  ["2", "abc"],
  ["3", "def"],
  ["4", "ghi"],
  ["5", "jkl"],
  ["6", "mno"],
  ["7", "pqrs"],
  ["8", "tuv"],
  ["9", "wxyz"],
];

const DIGIT: ReadonlyMap<string, string> = new Map(
  Object.entries(LETTERS).flatMap(([digit, letters]) => [...letters].map((letter) => [letter, digit] as const)),
);

// Letters NFD does not split into a base letter and a mark.
const UNSPLIT: Readonly<Record<string, string>> = { ø: "o", æ: "ae", œ: "oe", ß: "ss", ł: "l", đ: "d", þ: "th" };

/** `text` in lower case, with diacritics dropped: "Kärnan" is "karnan". */
export const fold = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[øæœßłđþ]/g, (letter) => UNSPLIT[letter] ?? letter);

/** Each word of `name` as the digits that type it. */
export const wordDigits = (name: string): string[] =>
  fold(name)
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "")
    .map((word) => [...word].map((char) => DIGIT.get(char) ?? char).join(""));

/**
 * How well `typed` matches `name`: 0 at the name's start, 1 at a later
 * word's start, undefined for no match. Typing may run on across words, so
 * "visual studio" is 84782788.
 */
export const nameRank = (name: string, typed: string): number | undefined => {
  const words = wordDigits(name);
  for (const [at] of words.entries()) {
    if (words.slice(at).join("").startsWith(typed)) {
      return at === 0 ? 0 : 1;
    }
  }
  return undefined;
};

/**
 * The ways `number` is written, as digits: as dialled, and for an
 * international number its national spellings with a trunk "0", since the
 * country code is one to three digits.
 */
const spellings = (number: string): string[] => {
  const dialled = dialable(number);
  const digits = dialled.replace(/\D/g, "");
  if (!dialled.startsWith("+")) {
    return [digits];
  }
  return [digits, ...[1, 2, 3].map((code) => `0${digits.slice(code)}`)];
};

/**
 * Whether `typed` is in `number`, written either way. A typed "+" starts an
 * international number, so it matches from the start: "+4673" is +46 73…
 * and, with a one- to three-digit country code, a national 073….
 */
export const numberHas = (number: string, typed: string): boolean => {
  if (!typed.startsWith("+")) {
    return spellings(number).some((spelling) => spelling.includes(typed));
  }
  const wanted = typed.slice(1);
  const dialled = dialable(number);
  const digits = dialled.replace(/\D/g, "");
  if (dialled.startsWith("+")) {
    return digits.startsWith(wanted);
  }
  return (
    digits.startsWith("0") &&
    [1, 2, 3].some((code) => wanted.length > code && digits.slice(1).startsWith(wanted.slice(code)))
  );
};

export type ContactHit = { contact: Contact; number: string };

export type Hits<T> = { apps: T[]; contacts: ContactHit[] };

/** Digits typed before a number search starts: fewer match nearly every number. */
const NUMBER_FROM = 3;

/**
 * The apps and contacts `typed` finds, best first: matches at a name's
 * start, then at a later word, then by number; shorter names first.
 */
export const t9 = <T extends { readonly label: string }>(
  typed: string,
  apps: readonly T[],
  contacts: readonly Contact[],
): Hits<T> => {
  if (typed === "") {
    return { apps: [], contacts: [] };
  }
  const ranked = <U>(items: readonly U[], rank: (item: U) => number | undefined, name: (item: U) => string) =>
    items
      .map((item) => ({ item, rank: rank(item) }))
      .filter((each): each is { item: U; rank: number } => each.rank !== undefined)
      .sort(
        (one, other) =>
          one.rank - other.rank ||
          name(one.item).length - name(other.item).length ||
          name(one.item).localeCompare(name(other.item)),
      )
      .map(({ item }) => item);
  const byNumber = typed.length >= NUMBER_FROM;
  const contactHits = contacts.map((contact): ContactHit & { rank: number | undefined } => {
    const byName = nameRank(contact.name, typed);
    const number =
      (byNumber ? contact.numbers.find((each) => numberHas(each, typed)) : undefined) ?? contact.numbers[0];
    return {
      contact,
      number: number ?? "",
      rank: byName ?? (byNumber && contact.numbers.some((each) => numberHas(each, typed)) ? 2 : undefined),
    };
  });
  return {
    apps: ranked(
      apps,
      (app) => nameRank(app.label, typed),
      (app) => app.label,
    ),
    contacts: ranked(
      contactHits,
      (hit) => hit.rank,
      (hit) => hit.contact.name,
    ).map(({ contact, number }) => ({
      contact,
      number,
    })),
  };
};

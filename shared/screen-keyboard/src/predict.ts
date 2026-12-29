// Word completion: the words that start as the word being typed does, most
// common first. Measured on fp4 with 50k words a language: a lookup takes
// under 1 ms (domicile-svelte#104).

import type { ContentHint, ContentPurpose, KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";
import { fold } from "@domicile-svelte/svelte";

/** Words sorted by their folded spelling, each with its rank: 0 is the most common. */
export type Words = {
  readonly words: readonly string[];
  readonly keys: readonly string[];
  readonly ranks: Uint32Array;
};

/**
 * Words from frequency lists, one word and its count a line, most common
 * first, such as OpenSubtitles' (hermitdave/FrequencyWords). A word in several
 * lists takes its best rank, so the lists interleave.
 */
export const wordsOf = (lists: readonly string[]): Words => {
  const best = new Map<string, number>();
  for (const list of lists) {
    let rank = 0;
    for (const line of list.split("\n")) {
      const word = line.split(" ", 1)[0] ?? "";
      if (word !== "") {
        best.set(word, Math.min(best.get(word) ?? rank, rank));
        rank++;
      }
    }
  }
  const entries = [...best].map(([word, rank]) => ({ word, rank, key: fold(word) }));
  entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.rank - b.rank));
  return {
    words: entries.map(({ word }) => word),
    keys: entries.map(({ key }) => key),
    ranks: Uint32Array.from(entries, ({ rank }) => rank),
  };
};

const firstFrom = (keys: readonly string[], prefix: string): number => {
  let low = 0;
  let high = keys.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((keys[middle] ?? "") < prefix) low = middle + 1;
    else high = middle;
  }
  return low;
};

/** `word` with the case `typed` has: a capital first letter, or all capitals. */
const casedAs = (word: string, typed: string): string =>
  typed.length > 1 && typed === typed.toUpperCase() && typed !== typed.toLowerCase()
    ? word.toUpperCase()
    : typed[0] !== undefined && typed[0] !== typed[0].toLowerCase()
      ? (word[0]?.toUpperCase() ?? "") + word.slice(1)
      : word;

/**
 * Up to `limit` words that complete `typed`, most common first. A word that
 * starts with `typed` as written comes before one that matches only without
 * diacritics, so "har" offers "har" before "här". `typed` itself is left out.
 */
export const complete = (words: Words, typed: string, limit = 3): string[] => {
  const prefix = fold(typed);
  if (prefix === "") {
    return [];
  }
  const lower = typed.toLowerCase();
  // The best `limit` so far, kept sorted: a one-letter prefix spans thousands of words.
  const best: { word: string; score: number }[] = [];
  for (let at = firstFrom(words.keys, prefix); words.keys[at]?.startsWith(prefix) === true; at++) {
    const word = words.words[at] ?? "";
    if (word.toLowerCase() !== lower) {
      const exact = word.toLowerCase().startsWith(lower);
      const score = (words.ranks[at] ?? 0) + (exact ? 0 : words.words.length);
      if (best.length < limit || score < (best.at(-1)?.score ?? Infinity)) {
        const place = best.findIndex((kept) => score < kept.score);
        best.splice(place === -1 ? best.length : place, 0, { word, score });
        best.length = Math.min(best.length, limit);
      }
    }
  }
  return best.map(({ word }) => casedAs(word, typed));
};

/** The word the cursor is at the end of: the letters and apostrophes just before it. */
export const wordBefore = (text: string): string => /[\p{L}\p{M}']*$/u.exec(text)?.[0] ?? "";

/** A field's purposes and hints that take no suggestions: secrets, numbers, addresses, terminals. */
const NO_SUGGESTIONS_PURPOSES: ReadonlySet<ContentPurpose> = new Set([
  "digits",
  "number",
  "phone",
  "url",
  "email",
  "password",
  "pin",
  "date",
  "time",
  "datetime",
  "terminal",
]);
const NO_SUGGESTIONS_HINTS: ReadonlySet<ContentHint> = new Set(["hidden_text", "sensitive_data"]);

/** Whether a field takes word suggestions: it says its text, and is no secret, number or address. */
export const suggests = (field: Pick<KeyboardField, "purpose" | "hints" | "surrounding">): boolean =>
  field.surrounding !== undefined &&
  !NO_SUGGESTIONS_PURPOSES.has(field.purpose) &&
  !field.hints.some((hint) => NO_SUGGESTIONS_HINTS.has(hint));

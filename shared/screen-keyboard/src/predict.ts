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

/** Words the phone learned from what was typed: by the word in lower case, as last typed and how often. */
export type Learned = ReadonlyMap<string, { readonly word: string; readonly count: number }>;

/** How many words it keeps; the least used go first. */
export const LEARNED_LIMIT = 5000;

/** A word not in the lists is offered from its second use, so a typo typed once never is. */
export const OFFERED_FROM = 2;

/** `learned` with one more use of `word`, as typed this time. */
export const learn = (learned: Learned, word: string, limit = LEARNED_LIMIT): Learned => {
  const key = word.toLowerCase();
  const next = new Map(learned);
  next.delete(key);
  next.set(key, { word, count: (learned.get(key)?.count ?? 0) + 1 });
  if (next.size > limit) {
    // The word just typed stays, or a full store would never take a new one.
    // Of the rest the least used go; among equals the oldest: Map order is
    // oldest use first, so reversed, the stable sort keeps the newer.
    const kept = [...learned]
      .filter(([other]) => other !== key)
      .reverse()
      .sort(([, a], [, b]) => b.count - a.count)
      .slice(0, limit - 1);
    const keys = new Set([key, ...kept.map(([other]) => other)]);
    return new Map([...next].filter(([kept]) => keys.has(kept)));
  }
  return next;
};

/** Learned words from what {@link learnedJson} wrote; anything unreadable starts over. */
export const readLearned = (json: string | null): Learned => {
  try {
    const parsed: unknown = JSON.parse(json ?? "[]");
    if (!Array.isArray(parsed)) return new Map();
    return new Map(
      parsed.flatMap((entry: unknown) =>
        Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "number" && entry[1] > 0
          ? [[entry[0].toLowerCase(), { word: entry[0], count: entry[1] }] as const]
          : [],
      ),
    );
  } catch {
    return new Map();
  }
};

export const learnedJson = (learned: Learned): string =>
  JSON.stringify([...learned.values()].map(({ word, count }) => [word, count]));

/** For a word in lower case, the words that most often follow it, best first. */
export type NextWords = ReadonlyMap<string, readonly string[]>;

/**
 * Next-word tables, a line each, most common word first: a word, a tab, then
 * the words that follow it, best first, separated by spaces. A word in several
 * tables takes first the followers of the table it is more common in, so the
 * Swedish "jag" offers Swedish words before the English "JAG Corps".
 */
export const nextWordsOf = (tables: readonly string[]): NextWords => {
  const found = new Map<string, { readonly rank: number; readonly followers: readonly string[] }[]>();
  for (const table of tables) {
    let rank = 0;
    for (const line of table.split("\n")) {
      const [word = "", followers = ""] = line.split("\t", 2);
      if (word !== "" && followers !== "") {
        found.set(word, [...(found.get(word) ?? []), { rank, followers: followers.split(" ") }]);
        rank++;
      }
    }
  }
  return new Map(
    [...found].map(([word, lists]) => [
      word,
      [...new Set(lists.toSorted((a, b) => a.rank - b.rank).flatMap(({ followers }) => followers))],
    ]),
  );
};

// Ranked by tier, then by value: words that follow the previous one by their
// place, learned words by use, then the lists' by rank; in each, spelt as
// typed before a match only without diacritics.
type Candidate = { readonly word: string; readonly tier: number; readonly value: number };
const before = (a: Candidate, b: Candidate): boolean => a.tier < b.tier || (a.tier === b.tier && a.value < b.value);

/**
 * Up to `limit` words that complete `typed`. Words in `follows`, the ones
 * that most often come after the previous word, come first; then learned
 * words, most used first; then the lists' most common. A word that starts
 * with `typed` as written comes before one that matches only without
 * diacritics, so "har" offers "har" before "här". `typed` itself is left out.
 * With nothing typed, the offer is `follows` alone.
 */
export const complete = (
  words: Words,
  typed: string,
  limit = 3,
  learned: Learned = new Map(),
  follows: readonly string[] = [],
): string[] => {
  const prefix = fold(typed);
  if (prefix === "") {
    return follows.slice(0, limit);
  }
  const lower = typed.toLowerCase();
  // The best `limit` so far, kept sorted: a one-letter prefix spans thousands of words.
  const best: Candidate[] = [];
  const offer = (candidate: Candidate) => {
    if (best.length < limit || before(candidate, best.at(-1) ?? candidate)) {
      const place = best.findIndex((kept) => before(candidate, kept));
      best.splice(place === -1 ? best.length : place, 0, candidate);
      best.length = Math.min(best.length, limit);
    }
  };
  // Each word once: as a follower, else as learned, else from the lists.
  const offered = new Set<string>();
  follows.forEach((word, place) => {
    const key = word.toLowerCase();
    if (key !== lower && fold(word).startsWith(prefix)) {
      offered.add(key);
      offer({ word, tier: key.startsWith(lower) ? 0 : 1, value: place });
    }
  });
  const listed = new Set<string>();
  for (let at = firstFrom(words.keys, prefix); words.keys[at]?.startsWith(prefix) === true; at++) {
    const word = words.words[at] ?? "";
    const key = word.toLowerCase();
    const known = learned.get(key);
    if (known !== undefined) listed.add(key);
    if (key !== lower && !offered.has(key)) {
      const exact = key.startsWith(lower) ? 0 : 1;
      offer(
        known === undefined
          ? { word, tier: 4 + exact, value: words.ranks[at] ?? 0 }
          : { word: known.word, tier: 2 + exact, value: -known.count },
      );
    }
  }
  for (const [key, { word, count }] of learned) {
    if (
      key !== lower &&
      !listed.has(key) &&
      !offered.has(key) &&
      count >= OFFERED_FROM &&
      fold(word).startsWith(prefix)
    ) {
      offer({ word, tier: key.startsWith(lower) ? 2 : 3, value: -count });
    }
  }
  return best.map(({ word }) => casedAs(word, typed));
};

/** The word the cursor is at the end of: the letters and apostrophes just before it. */
export const wordBefore = (text: string): string => /[\p{L}\p{M}']*$/u.exec(text)?.[0] ?? "";

/**
 * The word before the one the cursor is at the end of, when only spaces, or
 * a comma and spaces, part them. After a sentence's end, a new line or
 * nothing, it is "": no word carries over.
 */
export const previousWord = (text: string): string =>
  /(?:^|[^\p{L}\p{M}'])([\p{L}\p{M}']+),? +[\p{L}\p{M}']*$/u.exec(text)?.[1] ?? "";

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

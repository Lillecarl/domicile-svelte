// Word completion: the words that start as the word being typed does, most
// common first. Measured on fp4 with 50k words a language: a lookup takes
// under 1 ms (domicile-svelte#104).

import type { ContentHint, ContentPurpose, KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";
import { fold } from "@domicile-svelte/svelte";

import { COMPLETION, corrections, type Corrector, probabilityCost, zipf } from "./correct";
import { firstFrom } from "./sorted";

/**
 * Words sorted by their folded spelling, each with its rank: 0 is the most
 * common. `listRanks` holds a word's rank in each list, one list a language,
 * {@link NOT_LISTED} where the list lacks it; `sizes` how many words each list has.
 */
export type Words = {
  readonly words: readonly string[];
  readonly keys: readonly string[];
  readonly ranks: Uint32Array;
  readonly listRanks: readonly Uint32Array[];
  readonly sizes: readonly number[];
};

export const NOT_LISTED = 0xffff_ffff;

/**
 * Words from frequency lists, one word and its count a line, most common
 * first, such as OpenSubtitles' (hermitdave/FrequencyWords), one list a
 * language. A word in several lists takes its best rank, so the lists
 * interleave when the text's language is not known.
 */
export const wordsOf = (lists: readonly string[]): Words => {
  const found = new Map<string, number[]>();
  const sizes = lists.map((list, at) => {
    let rank = 0;
    for (const line of list.split("\n")) {
      const word = line.split(" ", 1)[0] ?? "";
      // Subtitles write a stammer as "you-": 322 such words in the English list, 13 in the Swedish.
      if (word !== "" && !word.startsWith("-") && !word.endsWith("-")) {
        const ranks = found.get(word) ?? lists.map(() => NOT_LISTED);
        if (ranks[at] === NOT_LISTED) ranks[at] = rank;
        found.set(word, ranks);
        rank++;
      }
    }
    return rank;
  });
  const entries = [...found].map(([word, ranks]) => ({ word, ranks, rank: Math.min(...ranks), key: fold(word) }));
  entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.rank - b.rank));
  return {
    words: entries.map(({ word }) => word),
    keys: entries.map(({ key }) => key),
    ranks: Uint32Array.from(entries, ({ rank }) => rank),
    listRanks: lists.map((_, at) => Uint32Array.from(entries, ({ ranks }) => ranks[at] ?? NOT_LISTED)),
    sizes,
  };
};

/** `word` with the case `typed` has: a capital first letter, or all capitals. */
const casedAs = (word: string, typed: string): string =>
  typed.length > 1 && typed === typed.toUpperCase() && typed !== typed.toLowerCase()
    ? word.toUpperCase()
    : typed[0] !== undefined && typed[0] !== typed[0].toLowerCase()
      ? (word[0]?.toUpperCase() ?? "") + word.slice(1)
      : word;

/**
 * A word the phone learned: as last typed, and how often in each language.
 * `counts[0]` is its uses in text of no known language, `counts[1 + list]`
 * its uses in the language of that word list.
 */
export type LearnedWord = { readonly word: string; readonly counts: readonly number[] };

/** Words the phone learned from what was typed, by the word in lower case. */
export type Learned = ReadonlyMap<string, LearnedWord>;

/** How many words it keeps; the least used go first. */
export const LEARNED_LIMIT = 5000;

/** A word not in the lists is offered from its second use, so a typo typed once never is. */
export const OFFERED_FROM = 2;

/**
 * Each learned use of a word adds 1 / this to its probability. Measured with
 * `pynix task eval-keyboard --learn` (domicile-svelte#151): from 100 to 10000
 * learning gains more, and learning one language costs the other less; past
 * 10000 the gain falls.
 */
export const LEARNED_SCALE = 10_000;

const total = (counts: readonly number[]): number => counts.reduce((sum, count) => sum + count, 0);

/** `learned` with one more use of `word`, as typed this time, in the language of list `language`, if known. */
export const learn = (learned: Learned, word: string, language?: number, limit = LEARNED_LIMIT): Learned => {
  const key = word.toLowerCase();
  const slot = language === undefined ? 0 : language + 1;
  const counts = Array.from({ length: Math.max(slot + 1, learned.get(key)?.counts.length ?? 0) }, (_, at) => {
    const count = learned.get(key)?.counts[at] ?? 0;
    return at === slot ? count + 1 : count;
  });
  const next = new Map(learned);
  next.delete(key);
  next.set(key, { word, counts });
  if (next.size > limit) {
    // The word just typed stays, or a full store would never take a new one.
    // Of the rest the least used go; among equals the oldest: Map order is
    // oldest use first, so reversed, the stable sort keeps the newer.
    const kept = [...learned]
      .filter(([other]) => other !== key)
      .reverse()
      .sort(([, a], [, b]) => total(b.counts) - total(a.counts))
      .slice(0, limit - 1);
    const keys = new Set([key, ...kept.map(([other]) => other)]);
    return new Map([...next].filter(([kept]) => keys.has(kept)));
  }
  return next;
};

const isCounts = (counts: unknown): counts is number[] =>
  Array.isArray(counts) &&
  counts.every((count) => typeof count === "number" && count >= 0) &&
  counts.some((count) => count > 0);

/**
 * Learned words from what {@link learnedJson} wrote; anything unreadable
 * starts over. A word with one count, as an older keyboard wrote it, was
 * learned in no known language.
 */
export const readLearned = (json: string | null): Learned => {
  try {
    const parsed: unknown = JSON.parse(json ?? "[]");
    if (!Array.isArray(parsed)) return new Map();
    return new Map(
      parsed.flatMap((entry: unknown) => {
        if (!Array.isArray(entry) || typeof entry[0] !== "string") return [];
        const counts: unknown = typeof entry[1] === "number" ? [entry[1]] : entry[1];
        return isCounts(counts) ? [[entry[0].toLowerCase(), { word: entry[0], counts }] as const] : [];
      }),
    );
  } catch {
    return new Map();
  }
};

export const learnedJson = (learned: Learned): string =>
  JSON.stringify([...learned.values()].map(({ word, counts }) => [word, counts]));

/**
 * How often `known` was used in text of no known language, and in the
 * language of list `language`. Text of no known language counts no other
 * language's uses: summed, Swedish uses lifted English words at the start of
 * English text, 0.4–1.0 points of top 3 with 1–3 letters typed.
 */
const usesIn = (known: LearnedWord | undefined, language: number | undefined): number =>
  known === undefined ? 0 : (known.counts[0] ?? 0) + (language === undefined ? 0 : (known.counts[language + 1] ?? 0));

/**
 * The words that most often follow a word in one table's language, best
 * first, and the word's rank there. With counts: how often each followed
 * it, and how often any word did (`total`).
 */
export type Followers = {
  readonly table: number;
  readonly rank: number;
  readonly followers: readonly string[];
  readonly counts?: readonly number[];
  readonly total?: number;
};

/** For a word in lower case, its followers in each table that has it, the table it is most common in first. */
export type NextWords = ReadonlyMap<string, readonly Followers[]>;

/**
 * Next-word tables, one a language in the order of the word lists, a line
 * each, most common word first: a word, a tab, then the words that follow it,
 * best first, separated by spaces; then, optionally, a tab, how often each
 * followed it, separated by spaces, a tab, and how often any word did.
 */
export const nextWordsOf = (tables: readonly string[]): NextWords => {
  const found = new Map<string, Followers[]>();
  tables.forEach((text, table) => {
    let rank = 0;
    for (const line of text.split("\n")) {
      const [word = "", followers = "", counts = "", total = ""] = line.split("\t");
      if (word !== "" && followers !== "") {
        const names = followers.split(" ");
        const often = counts.split(" ").map(Number);
        const all = Number(total);
        const counted =
          often.length === names.length && often.every((count) => count > 0) && all > 0
            ? { counts: often, total: all }
            : {};
        found.set(word, [...(found.get(word) ?? []), { table, rank, followers: names, ...counted }]);
        rank++;
      }
    }
  });
  return new Map([...found].map(([word, lists]) => [word, lists.toSorted((a, b) => a.rank - b.rank)]));
};

/**
 * How likely each counted follower of `word` is after it, P(w|word), and
 * the share `left` for every other word: a first-order Markov chain. The
 * keyboard spreads what is left over the other words as they are common
 * alone (Katz backoff), and ranks all by how much likelier they are than
 * alone (CleverKeys' weighting, docs/design/keyboard-prior-art.md). In a
 * known `language` only that table's, as {@link followersOf}. Nothing for a
 * word with no counted followers.
 */
export type Likelier = { readonly given: ReadonlyMap<string, number>; readonly left: number };

export const likelierAfter = (next: NextWords, word: string, language?: number): Likelier | undefined => {
  const found = next.get(word.toLowerCase()) ?? [];
  const own = found.filter(({ table }) => table === language);
  const entry = (own.length > 0 ? own : found).find(({ counts, total }) => counts !== undefined && total !== undefined);
  if (entry?.counts === undefined || entry.total === undefined) return undefined;
  const { followers, counts, total } = entry;
  const given = new Map(followers.map((follower, place) => [follower, (counts[place] ?? 0) / total] as const));
  return { given, left: 1 - [...given.values()].reduce((sum, each) => sum + each, 0) };
};

/**
 * The words that most often follow `word`, best first. In a known `language`
 * only that table's, when it has the word, so Swedish text gets no English
 * followers. Otherwise every table's, first those of the table the word is
 * more common in: the Swedish "jag" offers Swedish words before the English
 * "JAG Corps".
 */
export const followersOf = (next: NextWords, word: string, language?: number): readonly string[] => {
  const found = next.get(word.toLowerCase()) ?? [];
  const own = found.filter(({ table }) => table === language);
  return [...new Set((own.length > 0 ? own : found).flatMap(({ followers }) => followers))];
};

/** The index of `word` in `words`, by its spelling in lower case, or -1. */
const indexOf = (words: Words, word: string): number => {
  const lower = word.toLowerCase();
  const key = fold(word);
  for (let at = firstFrom(words.keys, key); words.keys[at] === key; at++) {
    if (words.words[at]?.toLowerCase() === lower) return at;
  }
  return -1;
};

// Six listed words back decide, each worth 0.6 of the one after it; one word
// says at most e³ (a rank 20 times better) for a language, so one rare word
// cannot outvote the rest; a language wins by e¹ or more, else none does.
// `pynix task eval-keyboard` scores them (domicile-svelte#149).
const LANGUAGE_WORDS = 6;
const LANGUAGE_DECAY = 0.6;
const LANGUAGE_CLIP = 3;
const LANGUAGE_MARGIN = 1;

/** Each finished word: letters, marks and apostrophes with a character after them. */
const FINISHED_WORD = /[\p{L}\p{M}']+(?=[^\p{L}\p{M}'])/gu;

/**
 * The list, so the language, that the last words of `before` come from: the
 * one where they rank best, when it is clearly better than the others. A
 * word no list has says nothing; the word being typed is left out.
 */
export const languageOf = (words: Words, before: string): number | undefined => {
  if (words.listRanks.length < 2) return undefined;
  const penalties = words.listRanks.map(() => 0);
  // From the end back, so a long text costs no more than six listed words.
  const finished = before.match(FINISHED_WORD) ?? [];
  const recent: number[] = [];
  for (let place = finished.length - 1; place >= 0 && recent.length < LANGUAGE_WORDS; place--) {
    const at = indexOf(words, finished[place] ?? "");
    if (at !== -1) recent.push(at);
  }
  recent.forEach((at, back) => {
    const costs = words.listRanks.map((ranks, list) => {
      const rank = ranks[at] ?? NOT_LISTED;
      return Math.log((rank === NOT_LISTED ? (words.sizes[list] ?? 0) : rank) + 2);
    });
    const best = Math.min(...costs);
    costs.forEach((cost, list) => {
      penalties[list] = (penalties[list] ?? 0) + LANGUAGE_DECAY ** back * Math.min(cost - best, LANGUAGE_CLIP);
    });
  });
  const order = penalties.map((penalty, list) => ({ penalty, list })).toSorted((a, b) => a.penalty - b.penalty);
  const [first, second] = order;
  return first !== undefined && second !== undefined && second.penalty - first.penalty >= LANGUAGE_MARGIN
    ? first.list
    : undefined;
};

// Ranked by tier, then by value: words that follow the previous one by their
// place, learned words by use, then the lists' by rank, the text's language
// before the others; in each, spelt as typed before a match only without
// diacritics.
type Candidate = { readonly word: string; readonly tier: number; readonly value: number };
const before = (a: Candidate, b: Candidate): boolean => a.tier < b.tier || (a.tier === b.tier && a.value < b.value);

/** What {@link complete} offers from besides the lists, and how many. */
export type Context = {
  readonly limit?: number;
  readonly learned?: Learned;
  /** Each learned use adds 1 / this to a word's probability ({@link LEARNED_SCALE}). */
  readonly learnedScale?: number;
  /** The words that most often follow the previous one, best first. */
  readonly follows?: readonly string[];
  /** How likely each word is after the previous one ({@link likelierAfter}). */
  readonly likelier?: Likelier | undefined;
  /** The list of the text's language: its words come before the other lists', by its ranks. */
  readonly language?: number | undefined;
  /** With it, words one slip away are offered too. */
  readonly corrector?: Corrector | undefined;
};

/**
 * Up to `limit` words that complete `typed`. Words in `follows`, the ones
 * that most often come after the previous word, come first, unless
 * `likelier` says by how much: then each ranks with the lists' words, made
 * that much more common. Then learned words, most used first; then the
 * lists' most common, those of `language` first, and with `corrector` the
 * words one slip away, ranked with them by the slip's cost and how common
 * each is. A word that starts with `typed` as
 * written comes before one that matches only without diacritics, so "har"
 * offers "har" before "här". `typed` itself is left out, and nothing typed is
 * ever replaced: these are only offers. With nothing typed, the offer is
 * `follows` alone.
 */
export const complete = (
  words: Words,
  typed: string,
  {
    limit = 3,
    learned = new Map(),
    learnedScale = LEARNED_SCALE,
    follows = [],
    likelier,
    language,
    corrector,
  }: Context = {},
): string[] => {
  const inLanguage = language === undefined ? undefined : words.listRanks[language];
  const size = words.sizes.reduce((most, each) => Math.max(most, each), 0);
  const ownSize = language === undefined ? size : (words.sizes[language] ?? size);
  /** A listed word's rank and its list's size: in `language`'s list when it has the word. */
  const placeOf = (at: number): { readonly rank: number; readonly of: number; readonly own: boolean } => {
    const own = inLanguage?.[at] ?? NOT_LISTED;
    return inLanguage !== undefined && own !== NOT_LISTED
      ? { rank: own, of: ownSize, own: true }
      : { rank: words.ranks[at] ?? 0, of: size, own: inLanguage === undefined };
  };
  // The followers take `given`; every other word shares what they leave, as
  // it is common alone: what they leave over what they would be alone.
  const alone = [...(likelier?.given.keys() ?? [])].reduce((sum, follower) => {
    const at = indexOf(words, follower);
    if (at === -1) return sum;
    const { rank, of } = placeOf(at);
    return sum + zipf(rank, of);
  }, 0);
  const others = likelier === undefined || alone >= 1 ? 1 : likelier.left / (1 - alone);
  /**
   * A word at `cost` beside how likely it is: as common as `rank` of `of`,
   * after the previous word, and with each of its learned `uses` adding
   * 1 / `learnedScale` (a cache model: a word in use is likelier again).
   */
  const ranked = (word: string, tier: number, cost: number, rank: number, of: number, uses: number): Candidate => {
    const given = likelier?.given.get(word.toLowerCase());
    const probability = (given ?? others * zipf(rank, of)) + uses / learnedScale;
    return { word, tier, value: cost + probabilityCost(probability, of) };
  };
  /** A listed word, as learned if it was; those of other languages a tier lower. */
  const fromList = (at: number, word: string, tier: number, cost: number): Candidate => {
    const { rank, of, own } = placeOf(at);
    const known = learned.get(word.toLowerCase());
    return ranked(known?.word ?? word, own ? tier : tier + 2, cost, rank, of, usesIn(known, language));
  };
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
  (likelier === undefined ? follows : []).forEach((word, place) => {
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
    listed.add(key);
    if (key !== lower && !offered.has(key)) offer(fromList(at, word, key.startsWith(lower) ? 4 : 5, COMPLETION));
  }
  if (corrector !== undefined) {
    for (const [at, cost] of corrections(words, typed, corrector)) {
      const word = words.words[at] ?? "";
      const key = word.toLowerCase();
      if (key !== lower && !offered.has(key) && words.keys[at]?.startsWith(prefix) !== true) {
        offer(fromList(at, word, 4, cost));
      }
    }
  }
  // A learned word no list has ranks as the last of its language's list; used
  // only in another language, it ranks with that language's words.
  for (const [key, known] of learned) {
    const own = usesIn(known, language);
    const uses = own >= OFFERED_FROM ? own : total(known.counts);
    if (
      key !== lower &&
      !listed.has(key) &&
      !offered.has(key) &&
      uses >= OFFERED_FROM &&
      fold(known.word).startsWith(prefix)
    ) {
      const tier = (key.startsWith(lower) ? 4 : 5) + (own === uses ? 0 : 2);
      const of = own === uses ? ownSize : size;
      offer(ranked(known.word, tier, COMPLETION, of, of, uses));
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

/**
 * The language `word` is learned in, typed after `before`: the text's, unless
 * only other lists have the word; then the one it ranks best in. No language
 * when neither the text nor the lists tell.
 */
export const languageToLearn = (words: Words, before: string, word: string): number | undefined => {
  const text = languageOf(words, before);
  const at = indexOf(words, word);
  if (at === -1) return text;
  const holding = words.listRanks.flatMap((ranks, list) => {
    const rank = ranks[at] ?? NOT_LISTED;
    return rank === NOT_LISTED ? [] : [{ list, rank }];
  });
  if (text !== undefined && (holding.length === 0 || holding.some(({ list }) => list === text))) return text;
  return holding.toSorted((a, b) => a.rank - b.rank)[0]?.list;
};

/** `learned` with `word` learned, as typed or picked after the text `before` it. */
export const learnTyped = (words: Words, learned: Learned, before: string, word: string): Learned =>
  learn(learned, word, languageToLearn(words, before, word));

/** What the keyboard suggests from: the word lists, the next-word tables in the same order, and learned words. */
export type Model = {
  readonly words: Words;
  readonly next?: NextWords;
  readonly learned?: Learned;
  readonly learnedScale?: number;
  /** How to correct typos; without it, none are. */
  readonly corrector?: Corrector;
};

/**
 * Up to `limit` words for the text before the cursor: completions of the
 * word being typed, or with nothing typed the words that follow the
 * previous one, in the language of the last words.
 */
export const suggest = (
  { words, next = new Map(), learned, learnedScale, corrector }: Model,
  text: string,
  limit = 3,
): string[] => {
  const language = languageOf(words, text);
  const previous = previousWord(text);
  const follows = followersOf(next, previous, language);
  const likelier = likelierAfter(next, previous, language);
  return complete(words, wordBefore(text), {
    limit,
    learned,
    ...(learnedScale === undefined ? {} : { learnedScale }),
    follows,
    likelier,
    language,
    corrector,
  });
};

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

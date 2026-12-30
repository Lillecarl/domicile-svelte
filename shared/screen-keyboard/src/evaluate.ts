// How well the suggestions predict real text: for each word of held-out
// sentences, whether it is among the offered words with 0 to 3 of its letters
// typed, with and without the word before it (domicile-svelte#104). The
// method is CleverKeys' static evaluation (docs/design/keyboard-prior-art.md).

import { fold } from "@domicile-svelte/svelte";

import type { Keys } from "./correct";
import { type Learned, learnTyped, type Model, NOTHING_LEARNED, suggest } from "./predict";

/** Marks written against the word before them. */
const ATTACHED = /^[.,;:!?)\]}%]+$/u;

/** Tokens as typed: a space between them, none before a mark that ends a word. */
const textOf = (tokens: readonly string[]): string =>
  tokens.map((token, at) => (at === 0 || ATTACHED.test(token) ? token : ` ${token}`)).join("");

/** A word the keyboard can offer: letters, marks and apostrophes. */
const WORD = /^[\p{L}\p{M}']+$/u;

/**
 * The tokens of each sentence of a CoNLL-U file, as written: the FORM column
 * of each word line. Multiword ranges (1-2) and empty nodes (1.1) are left out.
 */
export const sentencesOf = (conllu: string): string[][] =>
  conllu
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.split("\t"))
        .filter((columns) => /^\d+$/.test(columns[0] ?? ""))
        .map((columns) => columns[1] ?? ""),
    )
    .filter((tokens) => tokens.length > 0);

/** Hits out of tries, for one number of typed letters. */
export type Score = { readonly hits: number; readonly tries: number };

/** Scores by typed letters (index 0 to `letters`), without and with the previous word. */
export type Evaluation = { readonly alone: readonly Score[]; readonly inContext: readonly Score[] };

/** Each word of `sentences` with the sentence before it, as typed. */
const typedWords = function* (
  sentences: readonly (readonly string[])[],
): Generator<{ readonly sentence: string; readonly target: string }> {
  for (const tokens of sentences) {
    for (const [at, target] of tokens.entries()) {
      if (WORD.test(target)) yield { sentence: at === 0 ? "" : `${textOf(tokens.slice(0, at))} `, target };
    }
  }
};

/** `learned` with every word of `sentences` learned, in order, as typed after the sentence before it. */
export const learnSentences = (
  { words, learned = NOTHING_LEARNED }: Model,
  sentences: readonly (readonly string[])[],
): Learned => {
  let known = learned;
  for (const { sentence, target } of typedWords(sentences)) known = learnTyped(words, known, sentence, target);
  return known;
};

/**
 * How often each word of `sentences` is among the `top` words offered. A
 * word counts for each number of typed letters shorter than itself. Alone,
 * the keyboard sees only the typed letters; in context, the sentence before
 * them too, as typed, and the model's learned words. With `learn`, each word
 * is learned once scored, as the phone does: `learned` is what the model
 * knows after the last.
 */
export const evaluate = (
  model: Model,
  sentences: readonly (readonly string[])[],
  { letters = 3, top = 3, learn = false }: { letters?: number; top?: number; learn?: boolean } = {},
): Evaluation & { readonly learned: Learned } => {
  const { words, corrector } = model;
  const tally = () => Array.from({ length: letters + 1 }, () => ({ hits: 0, tries: 0 }));
  const alone = tally();
  const inContext = tally();
  let known = model.learned ?? NOTHING_LEARNED;
  for (const { sentence, target } of typedWords(sentences)) {
    const wanted = target.toLowerCase();
    for (let typed = 0; typed <= Math.min(letters, target.length - 1); typed++) {
      const prefix = target.slice(0, typed);
      const score = (scores: { hits: number; tries: number }[], offered: readonly string[]) => {
        const tried = scores[typed];
        if (tried === undefined) return;
        tried.tries++;
        if (offered.some((word) => word.toLowerCase() === wanted)) tried.hits++;
      };
      score(alone, suggest({ words, corrector }, prefix, top));
      score(inContext, suggest({ ...model, learned: known }, sentence + prefix, top));
    }
    if (learn) known = learnTyped(words, known, sentence, target);
  }
  return { alone, inContext, learned: known };
};

/** How a word is mistyped: a neighbouring key, a letter left out, one typed twice, two swapped. */
export const SLIPS = ["neighbour", "omission", "doubled", "transposition"] as const;
export type Slip = (typeof SLIPS)[number];

/** Keys this close, in key widths, are neighbours: beside, or above or below with at most half a key's shift. */
const NEIGHBOUR_WIDTHS = 1.7;

/** Each letter's neighbouring keys' letters. */
export const neighboursOf = (keys: Keys): ReadonlyMap<string, readonly string[]> =>
  new Map(
    [...keys].map(([letter, at]) => [
      letter,
      [...keys]
        .filter(([other, to]) => other !== letter && Math.hypot(at.x - to.x, at.y - to.y) <= NEIGHBOUR_WIDTHS)
        .map(([other]) => other),
    ]),
  );

/** `word` in lower case with one `slip` at a place `seed` picks, or nothing when it has no such place. */
export const slipped = (
  word: string,
  slip: Slip,
  neighbours: ReadonlyMap<string, readonly string[]>,
  seed: number,
): string | undefined => {
  const letters = [...word.toLowerCase()];
  const places = letters
    .map((_, place) => place)
    .filter((place) =>
      slip === "neighbour"
        ? (neighbours.get(letters[place] ?? "")?.length ?? 0) > 0
        : slip === "transposition"
          ? letters[place + 1] !== undefined && letters[place + 1] !== letters[place]
          : slip === "omission"
            ? letters.length > 1 && letters[place] !== letters[place - 1] && letters[place] !== letters[place + 1]
            : true,
    );
  if (places.length === 0) return undefined;
  const place = places[seed % places.length] ?? 0;
  const letter = letters[place] ?? "";
  const near = neighbours.get(letter) ?? [];
  const changed =
    slip === "neighbour"
      ? letters.with(place, near[seed % near.length] ?? letter)
      : slip === "omission"
        ? letters.toSpliced(place, 1)
        : slip === "doubled"
          ? letters.toSpliced(place, 0, letter)
          : letters.with(place, letters[place + 1] ?? "").with(place + 1, letter);
  return changed.join("");
};

/** A seed from a sentence's and a word's place, the same on every run. */
const seedOf = (sentence: number, word: number): number => (Math.imul(sentence + 1, 2654435761) ^ (word * 40503)) >>> 0;

/** Typo scores by slip: the whole word typed with it, and its start. */
export type TypoEvaluation = {
  readonly whole: Readonly<Record<Slip, Score>>;
  readonly start: Readonly<Record<Slip, Score>>;
  /** Test words of {@link TYPO_FROM} letters or more, and how many of them no list has. */
  readonly words: number;
  readonly unlisted: number;
};

/** Words shorter than this are not slipped. */
export const TYPO_FROM = 4;
/** A start is the word less this many letters, slipped, from words this much longer than {@link TYPO_FROM}. */
const START_LESS = 2;

/**
 * How often each word of `sentences` of {@link TYPO_FROM} letters or more is
 * among the `top` offered when typed with one slip of each kind, after the
 * sentence before it: typed whole, and its start typed (the word less
 * {@link START_LESS} letters, slipped). The slips are made from `keys`; when
 * the model's corrector uses the same keys, these scores flatter it.
 */
export const evaluateTypos = (
  model: Model,
  keys: Keys,
  sentences: readonly (readonly string[])[],
  { top = 3 }: { top?: number } = {},
): TypoEvaluation => {
  const neighbours = neighboursOf(keys);
  const listed = new Set(model.words.keys);
  const tally = () =>
    Object.fromEntries(SLIPS.map((slip) => [slip, { hits: 0, tries: 0 }])) as Record<
      Slip,
      { hits: number; tries: number }
    >;
  const whole = tally();
  const start = tally();
  let words = 0;
  let unlisted = 0;
  sentences.forEach((tokens, sentenceAt) => {
    tokens.forEach((target, at) => {
      if (!WORD.test(target) || target.length < TYPO_FROM) return;
      words++;
      if (!listed.has(fold(target))) unlisted++;
      const sentence = at === 0 ? "" : `${textOf(tokens.slice(0, at))} `;
      const wanted = target.toLowerCase();
      const seed = seedOf(sentenceAt, at);
      for (const slip of SLIPS) {
        const score = (scores: Record<Slip, { hits: number; tries: number }>, typed: string | undefined) => {
          if (typed === undefined) return;
          scores[slip].tries++;
          if (suggest(model, sentence + typed, top).some((word) => word.toLowerCase() === wanted)) scores[slip].hits++;
        };
        score(whole, slipped(target, slip, neighbours, seed));
        if (target.length >= TYPO_FROM + START_LESS) {
          score(start, slipped(target.slice(0, -START_LESS), slip, neighbours, seed));
        }
      }
    });
  });
  return { whole, start, words, unlisted };
};

/** How often the meant word is among the `top` offered for each typo of hand-written pairs, a typo and its word a line. */
export const evaluatePairs = (model: Model, pairs: string, { top = 3 }: { top?: number } = {}): Score => {
  let hits = 0;
  let tries = 0;
  for (const line of pairs.split("\n")) {
    const [typo = "", meant = ""] = line.split("\t");
    if (typo === "" || meant === "" || line.startsWith("#")) continue;
    tries++;
    if (suggest(model, typo, top).some((word) => word.toLowerCase() === meant.toLowerCase())) hits++;
  }
  return { hits, tries };
};

// How well the suggestions predict real text: for each word of held-out
// sentences, whether it is among the offered words with 0 to 3 of its letters
// typed, with and without the word before it (domicile-svelte#104). The
// method is CleverKeys' static evaluation (docs/design/keyboard-prior-art.md).

import { type NextWords, suggest, type Words } from "./predict";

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

/**
 * How often each word of `sentences` is among the `top` words offered. A
 * word counts for each number of typed letters shorter than itself. Alone,
 * the keyboard sees only the typed letters; in context, the sentence before
 * them too, as typed. Nothing is learned.
 */
export const evaluate = (
  words: Words,
  next: NextWords,
  sentences: readonly (readonly string[])[],
  { letters = 3, top = 3 }: { letters?: number; top?: number } = {},
): Evaluation => {
  const tally = () => Array.from({ length: letters + 1 }, () => ({ hits: 0, tries: 0 }));
  const alone = tally();
  const inContext = tally();
  for (const tokens of sentences) {
    tokens.forEach((target, at) => {
      if (!WORD.test(target)) return;
      const sentence = at === 0 ? "" : `${textOf(tokens.slice(0, at))} `;
      const wanted = target.toLowerCase();
      for (let typed = 0; typed <= Math.min(letters, target.length - 1); typed++) {
        const prefix = target.slice(0, typed);
        const score = (scores: { hits: number; tries: number }[], offered: readonly string[]) => {
          const tried = scores[typed];
          if (tried === undefined) return;
          tried.tries++;
          if (offered.some((word) => word.toLowerCase() === wanted)) tried.hits++;
        };
        score(alone, suggest({ words }, prefix, top));
        score(inContext, suggest({ words, next }, sentence + prefix, top));
      }
    });
  }
  return { alone, inContext };
};

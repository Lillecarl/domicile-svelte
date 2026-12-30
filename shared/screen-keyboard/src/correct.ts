// Typo correction: the listed words one slip away from the typed letters,
// each with what the slip costs. Offered in the strip, never put in by itself
// (docs/design/keyboard-prior-art.md, domicile-svelte#104).

import { fold } from "@domicile-svelte/svelte";

import type { Centre } from "./layouts";
import type { Words } from "./predict";
import { firstFrom } from "./sorted";

/** Each letter key's centre, by its letter: where a slip lands decides what it costs. */
export type Keys = ReadonlyMap<string, Centre>;

/** How to correct: the keys, the fewest letters to correct ({@link CORRECT_FROM}), and the {@link CORRECTION} cost. */
export type Corrector = { readonly keys: Keys; readonly from?: number; readonly cost?: number };

// The costs of AOSP LatinIME's typing scorer (scoring_params.cpp, Apache-2.0),
// for typed text without tap positions: one key width away costs a
// substitution, and each further width costs more, up to a far one.
const SUBSTITUTION = 0.3806;
const SUBSTITUTION_A_WIDTH = 0.25;
const SUBSTITUTION_FAR = 1;
const OMISSION = 0.467;
const OMISSION_DOUBLED = 0.345;
const OMISSION_FIRST = 0.5256;
const INSERTION = 0.7248;
const INSERTION_REPEATED = 0.5508;
const INSERTION_FIRST = 0.7248 + 0.639;
const TRANSPOSITION = 0.5608;
/** What finishing a word costs: a completion is ranked with corrections by it. */
export const COMPLETION = 0.4836;
const FREQUENCY = 1.1214;
/**
 * What any correction costs on top of its slips: the typed letters are more
 * likely right than not. Measured with `pynix task eval-keyboard --correct`
 * (domicile-svelte#104): at 0, corrections took the strip from completions of
 * correctly typed starts (3 letters: 64.5 % to 53.7 % top 3 in English); at
 * 0.6 they cost at most 0.3 points there, and still recover 71–94 % of one
 * slip typed whole; at 1.0, 1–2 points less of those.
 */
export const CORRECTION = 0.6;

/** How common a word is, as a cost: 0 for the most common, {@link FREQUENCY} for the last of `size`. */
export const frequencyCost = (rank: number, size: number): number =>
  (FREQUENCY * Math.log(rank + 1)) / Math.log(size + 1);

/**
 * How likely the word of `rank` in a list of `size` is alone, read as a
 * Zipf list: 1 / (rank · H(size)). {@link frequencyCost} is its logarithm, so
 * a probability in context ranks on the same scale.
 */
export const zipf = (rank: number, size: number): number => 1 / ((rank + 1) * (Math.log(size) + 0.5772));

/**
 * What a word `likelier` times as likely after the previous word saves on its
 * {@link frequencyCost}: in a Zipf list a word `likelier` times as common
 * ranks `likelier` times higher.
 */
export const contextSaving = (likelier: number, size: number): number =>
  (FREQUENCY * Math.log(likelier)) / Math.log(size + 1);

/** Typed words shorter than this get no corrections: a short slip has too many readings. */
export const CORRECT_FROM = 3;
/** From this many letters, a slip also offers the words its corrected letters start. */
const PREFIX_FROM = 4;
/** How many words each corrected start offers at most, in spelling order. */
const PREFIX_SCAN = 256;

/** The keys by folded letter, the plain key first: å, ä and ö fold to a and o, and keep those keys. */
const foldedKeys = (keys: Keys): ReadonlyMap<string, Centre> =>
  new Map(
    [...keys]
      .toSorted(([a], [b]) => Number(fold(a) === a) - Number(fold(b) === b))
      .map(([letter, centre]) => [fold(letter), centre]),
  );

const substitution = (keys: ReadonlyMap<string, Centre>, typed: string, meant: string): number => {
  const from = keys.get(typed);
  const to = keys.get(meant);
  if (from === undefined || to === undefined) return SUBSTITUTION_FAR;
  const widths = Math.hypot(from.x - to.x, from.y - to.y);
  return Math.min(SUBSTITUTION_FAR, SUBSTITUTION + SUBSTITUTION_A_WIDTH * Math.max(0, widths - 1));
};

/** Each spelling one slip from `letters`, with the slip's lowest cost; `letters` itself is left out. */
const oneSlipFrom = (letters: readonly string[], keys: ReadonlyMap<string, Centre>): ReadonlyMap<string, number> => {
  const typed = letters.join("");
  const found = new Map<string, number>();
  const add = (spelling: string, cost: number) => {
    if (spelling !== typed && cost < (found.get(spelling) ?? Infinity)) found.set(spelling, cost);
  };
  const at = (from: number, to = letters.length) => letters.slice(from, to).join("");
  letters.forEach((letter, place) => {
    const head = at(0, place);
    const tail = at(place + 1);
    add(head + tail, place === 0 ? INSERTION_FIRST : letter === letters[place - 1] ? INSERTION_REPEATED : INSERTION);
    for (const other of keys.keys()) {
      if (other !== letter) add(head + other + tail, substitution(keys, letter, other));
      // A letter left out at the end is a completion, which the lists offer already.
      add(
        head + other + letter + tail,
        place === 0 ? OMISSION_FIRST : other === letter || other === letters[place - 1] ? OMISSION_DOUBLED : OMISSION,
      );
    }
    const next = letters[place + 1];
    if (next !== undefined && next !== letter) add(head + next + letter + at(place + 2), TRANSPOSITION);
  });
  return found;
};

/**
 * The words one slip from `typed`, by their place in `words`, with the
 * slip's cost: a key typed for another, a letter left out, typed twice or
 * too many, or two swapped. From {@link PREFIX_FROM} letters, also the words
 * the corrected letters start, at {@link COMPLETION} more. Spelling is
 * compared folded, so a missing å, ä or ö costs nothing.
 */
export const corrections = (
  words: Words,
  typed: string,
  { keys, from = CORRECT_FROM, cost: correction = CORRECTION }: Corrector,
): ReadonlyMap<number, number> => {
  const letters = [...fold(typed)];
  const found = new Map<number, number>();
  if (letters.length < from) return found;
  const starts = letters.length >= PREFIX_FROM;
  for (const [spelling, cost] of oneSlipFrom(letters, foldedKeys(keys))) {
    // Sorted keys: the word spelt so comes first, then the longer ones it starts.
    for (let at = firstFrom(words.keys, spelling), seen = 0; words.keys[at]?.startsWith(spelling) === true; at++) {
      const whole = words.keys[at] === spelling;
      if (!whole && (!starts || ++seen > PREFIX_SCAN)) break;
      const total = correction + (whole ? cost : cost + COMPLETION);
      if (total < (found.get(at) ?? Infinity)) found.set(at, total);
    }
  }
  return found;
};

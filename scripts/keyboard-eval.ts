// The keyboard's suggestions scored on held-out sentences (CoNLL-U files):
// how often the right word is in the top 3 with 0-3 letters typed, without
// and with the previous word. JSON on stdout, one entry per sentence file.
//
//   bun scripts/keyboard-eval.ts --words sv_50k.txt --words en_50k.txt \
//     --next next-words-sv.tsv --next next-words-en.tsv sv-test.conllu en-test.conllu
//
// `pynix task eval-keyboard` fetches the test sets and word lists.

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { evaluate, sentencesOf } from "../shared/screen-keyboard/src/evaluate";
import { nextWordsOf, wordsOf } from "../shared/screen-keyboard/src/predict";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    words: { type: "string", multiple: true, default: [] },
    next: { type: "string", multiple: true, default: [] },
  },
});
const read = (path: string) => readFileSync(path, "utf8");
const words = wordsOf(values.words.map(read));
const next = nextWordsOf(values.next.map(read));
const rate = ({ hits, tries }: { hits: number; tries: number }) =>
  tries === 0 ? null : Math.round((1000 * hits) / tries) / 10;
const results = positionals.map((path) => {
  const { alone, inContext } = evaluate(words, next, sentencesOf(read(path)));
  return {
    sentences: path,
    lettersTyped: alone.map((_, typed) => typed),
    words: alone.map(({ tries }) => tries),
    top3Percent: { alone: alone.map(rate), withPreviousWord: inContext.map(rate) },
  };
});
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);

// The keyboard's suggestions scored on held-out sentences (CoNLL-U files):
// how often the right word is in the top 3 (--top) with 0 to --letters letters typed,
// without and with the sentence before; with one slip typed (made from the
// Swedish letter page's keys); and for hand-written typos (--typos). JSON on
// stdout, one entry per sentence file. --correct turns the corrector on;
// --correct-from and --correction-cost change its two settings.
// --learn-from FILE (repeated) learns a file's sentences before any scoring;
// --learn learns each word once scored, from one file into the next, as the
// phone does. Typos are scored with what was learned before their file.
//
//   bun scripts/keyboard-eval.ts --words sv_50k.txt --words en_50k.txt \
//     --next next-words-sv.tsv --next next-words-en.tsv --correct sv-test.conllu en-test.conllu
//
// `pynix task eval-keyboard` fetches the test sets and word lists.

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import {
  evaluate,
  evaluatePairs,
  evaluateTypos,
  learnSentences,
  type Score,
  sentencesOf,
} from "../shared/screen-keyboard/src/evaluate";
import { letterCentres } from "../shared/screen-keyboard/src/layouts";
import { nextWordsOf, readLearned, wordsOf } from "../shared/screen-keyboard/src/predict";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    words: { type: "string", multiple: true, default: [] },
    next: { type: "string", multiple: true, default: [] },
    typos: { type: "string", multiple: true, default: [] },
    letters: { type: "string", default: "3" },
    top: { type: "string", default: "3" },
    correct: { type: "boolean", default: false },
    "correct-from": { type: "string" },
    "correction-cost": { type: "string" },
    learn: { type: "boolean", default: false },
    "learn-from": { type: "string", multiple: true, default: [] },
    "learned-scale": { type: "string" },
    "pair-scale": { type: "string" },
  },
});
const read = (path: string) => readFileSync(path, "utf8");
const top = Number(values.top);
const keys = letterCentres("swedish");
const model = {
  words: wordsOf(values.words.map(read)),
  next: nextWordsOf(values.next.map(read)),
  ...(values["learned-scale"] === undefined ? {} : { learnedScale: Number(values["learned-scale"]) }),
  ...(values["pair-scale"] === undefined ? {} : { pairScale: Number(values["pair-scale"]) }),
  ...(values.correct
    ? {
        corrector: {
          keys,
          ...(values["correct-from"] === undefined ? {} : { from: Number(values["correct-from"]) }),
          ...(values["correction-cost"] === undefined ? {} : { cost: Number(values["correction-cost"]) }),
        },
      }
    : {}),
};
const rate = ({ hits, tries }: Score) => (tries === 0 ? null : Math.round((1000 * hits) / tries) / 10);
const rates = (scores: Readonly<Record<string, Score>>) =>
  Object.fromEntries(Object.entries(scores).map(([slip, score]) => [slip, rate(score)]));
let learned = values["learn-from"].reduce(
  (known, path) => learnSentences({ ...model, learned: known }, sentencesOf(read(path))),
  readLearned(null),
);
const results = positionals.map((path) => {
  const sentences = sentencesOf(read(path));
  const typos = evaluateTypos({ ...model, learned }, keys, sentences, { top });
  const scored = evaluate({ ...model, learned }, sentences, {
    letters: Number(values.letters),
    top,
    learn: values.learn,
  });
  const { alone, inContext } = scored;
  learned = scored.learned;
  return {
    sentences: path,
    lettersTyped: alone.map((_, typed) => typed),
    words: alone.map(({ tries }) => tries),
    top3Percent: { alone: alone.map(rate), withPreviousWord: inContext.map(rate) },
    oneSlip: {
      words: typos.words,
      unlistedPercent: rate({ hits: typos.unlisted, tries: typos.words }),
      wholeTop3Percent: rates(typos.whole),
      startTop3Percent: rates(typos.start),
    },
  };
});
const handWritten = values.typos.map((path) => ({
  typos: path,
  top3Percent: rate(evaluatePairs(model, read(path), { top })),
}));
process.stdout.write(`${JSON.stringify({ corrector: model.corrector ?? null, results, handWritten }, null, 2)}\n`);

import { describe, expect, test } from "bun:test";

import { evaluate, sentencesOf } from "./evaluate";
import { nextWordsOf, wordsOf } from "./predict";

const CONLLU = [
  "# sent_id = 1",
  "1\tJag\tjag\tPRON",
  "2-3\tdu'r\t_\t_",
  "2\tär\tvara\tAUX",
  "2.1\tgap\t_\t_",
  "3\thär\thär\tADV",
  "4\t.\t.\tPUNCT",
  "",
  "# sent_id = 2",
  "1\tHej\thej\tINTJ",
  "",
].join("\n");

describe("CoNLL-U sentences", () => {
  test("are the word forms, without multiword ranges or empty nodes", () => {
    expect(sentencesOf(CONLLU)).toEqual([["Jag", "är", "här", "."], ["Hej"]]);
  });
});

describe("evaluation", () => {
  const words = wordsOf([["jag 9", "är 8", "här 7", "hej 6", "hus 5"].join("\n")]);
  const next = nextWordsOf(["jag\tär\när\thär"]);

  test("counts a hit when the word is offered, for each number of typed letters", () => {
    const { alone, inContext } = evaluate(words, next, [["Jag", "är", "här", "."]]);
    // "är" (2 letters) is tried with 0 and 1 typed; "här" and "Jag" with 0, 1 and 2.
    expect(alone.map(({ tries }) => tries)).toEqual([3, 3, 2, 0]);
    // Nothing typed and no previous word offers nothing.
    expect(alone[0]).toEqual({ hits: 0, tries: 3 });
    // The previous word offers "är" after "Jag" and "här" after "är" with nothing typed.
    expect(inContext[0]).toEqual({ hits: 2, tries: 3 });
  });

  test("a word is not offered once typed in full, so it is never tried that way", () => {
    expect(evaluate(words, next, [["är"]], { letters: 3 }).alone[2]).toEqual({ hits: 0, tries: 0 });
  });
});

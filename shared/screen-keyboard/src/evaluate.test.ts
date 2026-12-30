import { describe, expect, test } from "bun:test";

import { evaluate, evaluatePairs, evaluateTypos, neighboursOf, sentencesOf, slipped } from "./evaluate";
import { letterCentres } from "./layouts";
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
    const { alone, inContext } = evaluate({ words, next }, [["Jag", "är", "här", "."]]);
    // "är" (2 letters) is tried with 0 and 1 typed; "här" and "Jag" with 0, 1 and 2.
    expect(alone.map(({ tries }) => tries)).toEqual([3, 3, 2, 0]);
    // Nothing typed and no previous word offers nothing.
    expect(alone[0]).toEqual({ hits: 0, tries: 3 });
    // The previous word offers "är" after "Jag" and "här" after "är" with nothing typed.
    expect(inContext[0]).toEqual({ hits: 2, tries: 3 });
  });

  test("a word is not offered once typed in full, so it is never tried that way", () => {
    expect(evaluate({ words, next }, [["är"]], { letters: 3 }).alone[2]).toEqual({ hits: 0, tries: 0 });
  });
});

describe("slips", () => {
  const neighbours = neighboursOf(letterCentres("swedish"));

  test("a key's neighbours are beside it, and above or below it as the rows are shifted", () => {
    expect(neighbours.get("s")?.toSorted()).toEqual(["a", "d", "w", "z"]);
    expect(neighbours.get("å")?.toSorted()).toEqual(["p", "ä"]);
  });

  test("each kind changes the word once, the same way for the same seed", () => {
    expect(slipped("Hus", "omission", neighbours, 0)).toBe("us");
    expect(slipped("hus", "doubled", neighbours, 1)).toBe("huus");
    expect(slipped("hus", "transposition", neighbours, 0)).toBe("uhs");
    expect(slipped("hus", "neighbour", neighbours, 2)).toBe(slipped("hus", "neighbour", neighbours, 2));
    expect(slipped("hus", "neighbour", neighbours, 2)).not.toBe("hus");
    expect(slipped("aa", "transposition", neighbours, 0)).toBeUndefined();
  });
});

describe("typo evaluation", () => {
  const words = wordsOf([["kommer 9", "tack 8", "hejsan 7"].join("\n")]);
  const keys = letterCentres("swedish");

  test("scores each slip kind, typed whole and as a start", () => {
    const off = evaluateTypos({ words }, keys, [["kommer", "tack"]]);
    const on = evaluateTypos({ words, corrector: { keys } }, keys, [["kommer", "tack"]]);
    expect(off.words).toBe(2);
    expect(off.unlisted).toBe(0);
    expect(off.whole.neighbour.tries).toBe(2);
    expect(off.start.neighbour.tries).toBe(1);
    expect(on.whole.neighbour.hits).toBeGreaterThan(off.whole.neighbour.hits);
  });

  test("hand-written pairs, comments and blank lines skipped", () => {
    const pairs = "# a comment\nkomer\tkommer\n\ntakc\ttack\n";
    expect(evaluatePairs({ words }, pairs)).toEqual({ hits: 0, tries: 2 });
    expect(evaluatePairs({ words, corrector: { keys } }, pairs)).toEqual({ hits: 2, tries: 2 });
  });
});

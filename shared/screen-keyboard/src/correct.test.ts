import { describe, expect, test } from "bun:test";

import { corrections } from "./correct";
import { letterCentres } from "./layouts";
import { complete, suggest, wordsOf } from "./predict";

const keys = letterCentres("swedish");
const corrector = { keys };
const SWEDISH = ["jag 900", "kommer 800", "tack 700", "hus 600", "huset 500", "måndag 400", "kommun 300"].join("\n");
const ENGLISH = ["the 900", "because 800", "tack 1"].join("\n");
const words = wordsOf([SWEDISH, ENGLISH]);
const corrected = (typed: string) =>
  [...corrections(words, typed, corrector)].toSorted(([, a], [, b]) => a - b).map(([at]) => words.words[at]);

describe("corrections", () => {
  test("find the word one slip away: a letter left out, doubled, swapped or a neighbour key", () => {
    expect(corrected("komer")[0]).toBe("kommer");
    expect(corrected("tackk")[0]).toBe("tack");
    expect(corrected("atck")[0]).toBe("tack");
    expect(corrected("tavk")[0]).toBe("tack");
  });

  test("a missing å, ä or ö costs nothing more than the slip", () => {
    expect(corrected("mandg")[0]).toBe("måndag");
  });

  test("from four letters, a slipped start offers the words it starts", () => {
    expect(corrected("kpmm")).toContain("kommer");
  });

  test("a near key costs less than a far one", () => {
    const near = corrections(words, "tavk", corrector);
    const far = corrections(words, "tapk", corrector);
    const tack = words.words.indexOf("tack");
    expect(near.get(tack) ?? 9).toBeLessThan(far.get(tack) ?? 9);
  });

  test("short words get none", () => {
    expect(corrected("hu")).toEqual([]);
  });
});

describe("suggestions with corrections", () => {
  test("are offered, as typed case, and only with the keys", () => {
    expect(complete(words, "Komer", { corrector })).toContain("Kommer");
    expect(complete(words, "komer")).toEqual([]);
  });

  test("follow the text: a slip after other words is corrected too", () => {
    expect(suggest({ words, corrector }, "jag komer")).toContain("kommer");
  });

  test("a correct start keeps its completions first", () => {
    expect(complete(words, "hus", { corrector })[0]).toBe("huset");
  });
});

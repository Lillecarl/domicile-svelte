import { describe, expect, test } from "bun:test";

import {
  complete,
  followersOf,
  languageOf,
  type Learned,
  likelierAfter,
  learn,
  learnedJson,
  forget,
  forgettable,
  learnTyped,
  NOTHING_LEARNED,
  nextWordsOf,
  previousWord,
  readLearned,
  suggest,
  suggests,
  wordBefore,
  wordsOf,
} from "./predict";

const SWEDISH = ["jag 900", "det 800", "här 700", "har 600", "hur 500", "huset 400", "hus 300", ""].join("\n");
const ENGLISH = ["the 900", "house 800", "how 700", "hus 1"].join("\n");

describe("completion", () => {
  const words = wordsOf([SWEDISH, ENGLISH]);

  test("offers the most common words that start as typed", () => {
    expect(complete(words, "hu")).toEqual(["hus", "hur", "huset"]);
  });

  test("a listed stammer, a word with a loose hyphen, is left out", () => {
    const stammers = wordsOf([["because 9", "because- 8", "-bec 7", "be-cause 6"].join("\n")]);
    expect(complete(stammers, "bec")).toEqual(["because"]);
    expect(complete(stammers, "be")).toEqual(["because", "be-cause"]);
  });

  test("a word in two lists takes its better rank", () => {
    // "hus" is 7th in Swedish but 4th in English.
    expect(complete(words, "hu", { limit: 10 })).toEqual(["hus", "hur", "huset"]);
  });

  test("spelt as typed comes before a match without diacritics", () => {
    expect(complete(words, "ha")).toEqual(["har", "här"]);
    expect(complete(words, "hä")).toEqual(["här", "har"]);
  });

  test("the typed word itself is left out", () => {
    expect(complete(words, "huset")).toEqual([]);
  });

  test("keeps the typed word's capitals", () => {
    expect(complete(words, "Hu")).toEqual(["Hus", "Hur", "Huset"]);
    expect(complete(words, "HU")).toEqual(["HUS", "HUR", "HUSET"]);
  });

  test("nothing typed offers nothing", () => {
    expect(complete(words, "")).toEqual([]);
  });

  test("offers at most the limit", () => {
    expect(complete(words, "h", { limit: 2 })).toEqual(["house", "här"]);
  });
});

describe("the text's language", () => {
  const words = wordsOf([SWEDISH, ENGLISH]);
  const next = nextWordsOf(["i\tdag huset", "i\thave think"]);

  test("is the list the last finished words rank best in", () => {
    expect(languageOf(words, "jag ")).toBe(0);
    expect(languageOf(words, "the house ")).toBe(1);
  });

  test("is unknown from shared, unlisted or unfinished words alone", () => {
    expect(languageOf(words, "hus ")).toBeUndefined();
    expect(languageOf(words, "blorp ")).toBeUndefined();
    expect(languageOf(words, "jag")).toBeUndefined();
    expect(languageOf(wordsOf([SWEDISH]), "jag ")).toBeUndefined();
  });

  test("follows the newer words when the text changes language", () => {
    expect(languageOf(words, "jag det the house ")).toBe(1);
  });

  test("puts its own words before the other lists'", () => {
    // "house" is more common in English than "här" is in Swedish.
    expect(complete(words, "h", { limit: 2 })).toEqual(["house", "här"]);
    expect(complete(words, "h", { limit: 2, language: 0 })).toEqual(["här", "har"]);
    expect(complete(words, "ho", { language: 0 })).toEqual(["house", "how"]);
  });

  test('picks the followers: Swedish text after "i" gets no English words', () => {
    expect(suggest({ words, next }, "jag är i ")).toEqual(["dag", "huset"]);
    expect(suggest({ words, next }, "the house i ")).toEqual(["have", "think"]);
  });

  test("a lone i stays as typed: no English capital in Swedish text", () => {
    const both = wordsOf([SWEDISH, ["I 900", "in 800"].join("\n")]);
    expect(suggest({ words: both }, "jag är i")).not.toContain("I");
    expect(suggest({ words: both }, "i")).not.toContain("I");
  });
});

describe("the word at the cursor", () => {
  test("is the letters just before it", () => {
    expect(wordBefore("I'm at hu")).toBe("hu");
    expect(wordBefore("don'")).toBe("don'");
    expect(wordBefore("på gång ")).toBe("");
    expect(wordBefore("räksmörgås")).toBe("räksmörgås");
  });
});

describe("fields", () => {
  const field = { purpose: "normal" as const, hints: [], surrounding: { text: "", cursor: 0, anchor: 0 } };

  test("plain text gets suggestions", () => {
    expect(suggests(field)).toBe(true);
  });

  test("secrets, numbers and fields that hide their text get none", () => {
    expect(suggests({ ...field, purpose: "password" })).toBe(false);
    expect(suggests({ ...field, purpose: "url" })).toBe(false);
    expect(suggests({ ...field, hints: ["sensitive_data"] })).toBe(false);
    expect(suggests({ ...field, surrounding: undefined })).toBe(false);
  });
});

describe("learning", () => {
  const words = wordsOf([SWEDISH, ENGLISH]);
  const typedTimes = (word: string, times: number, from: Learned = NOTHING_LEARNED, language?: number): Learned =>
    Array.from({ length: times }).reduce<Learned>((learned) => learn(learned, word, { language }), from);
  // The fixture's lists are tiny, so a learned use must weigh more than on the phone.
  const learnedScale = 10;

  test("lifts a word by its uses, ranked with the lists' words", () => {
    const weak = { learnedScale: 100 };
    expect(complete(words, "hu", { ...weak, learned: typedTimes("huset", 1) })).toEqual(["hus", "hur", "huset"]);
    expect(complete(words, "hu", { ...weak, learned: typedTimes("huset", 2) })).toEqual(["hus", "huset", "hur"]);
    expect(complete(words, "hu", { ...weak, learned: typedTimes("huset", 4) })).toEqual(["huset", "hus", "hur"]);
  });

  test("the more used of two learned words comes first", () => {
    const learned = typedTimes("hur", 6, typedTimes("huset", 3));
    expect(complete(words, "hu", { learnedScale, learned })).toEqual(["hur", "huset", "hus"]);
  });

  test("an unlisted word is offered from its second use, so a typo typed once is not", () => {
    expect(complete(words, "hu", { learnedScale, learned: typedTimes("hulken", 1) })).toEqual(["hus", "hur", "huset"]);
    expect(complete(words, "hu", { learnedScale, learned: typedTimes("hulken", 2) })).toContain("hulken");
  });

  test("keeps a name's capital as typed", () => {
    expect(complete(words, "ca", { learnedScale, learned: typedTimes("Carl", 2) })).toEqual(["Carl"]);
    expect(complete(words, "hu", { learnedScale, learned: typedTimes("Huset", 3) })[0]).toBe("Huset");
  });

  test("a word learned in one language lifts nothing in another", () => {
    const learned = typedTimes("how", 20, NOTHING_LEARNED, 1);
    expect(complete(words, "h", { learnedScale, learned, language: 0, limit: 2 })).toEqual(["här", "har"]);
    expect(complete(words, "h", { learnedScale, learned, language: 1, limit: 1 })).toEqual(["how"]);
    expect(complete(words, "h", { learnedScale, learned, limit: 1 })).toEqual(["house"]);
  });

  test("an unlisted word used only in another language ranks with that language's words", () => {
    const learned = typedTimes("hulken", 2, NOTHING_LEARNED, 1);
    expect(complete(words, "hu", { learnedScale, learned, language: 0, limit: 4 })).toEqual([
      "hur",
      "huset",
      "hus",
      "hulken",
    ]);
  });

  test("is learned in the text's language, or the only list that has the word", () => {
    const countsOf = (before: string, word: string) =>
      learnTyped(words, NOTHING_LEARNED, before, word).words.get(word.toLowerCase())?.counts;
    expect(countsOf("jag ", "hus")).toEqual([0, 1]);
    expect(countsOf("the house ", "hus")).toEqual([0, 0, 1]);
    expect(countsOf("", "house")).toEqual([0, 0, 1]);
    expect(countsOf("jag ", "house")).toEqual([0, 0, 1]);
    expect(countsOf("jag ", "blorp")).toEqual([0, 1]);
    expect(countsOf("", "blorp")).toEqual([1]);
  });

  test("keeps at most the limit, dropping the least used", () => {
    const learned = learn(typedTimes("tre", 1, typedTimes("två", 2, typedTimes("ett", 3))), "fyra", { limit: 3 });
    expect([...learned.words.keys()].sort()).toEqual(["ett", "fyra", "två"]);
  });

  test("a full store still takes a new word", () => {
    const full = typedTimes("två", 2, typedTimes("ett", 2));
    expect([...learn(full, "tre", { limit: 2 }).words.keys()].sort()).toEqual(["tre", "två"]);
  });

  test("survives being written and read back, and garbage reads as nothing", () => {
    const learned = typedTimes("Carl", 2);
    expect(readLearned(learnedJson(learned))).toEqual(learned);
    expect(readLearned("not json")).toEqual(NOTHING_LEARNED);
    expect(readLearned('[["ok", 1], [2, "x"], ["bad", -1], ["zero", [0, 0]]]').words.size).toBe(1);
    expect(readLearned('[["Carl", 2]]').words.get("carl")).toEqual({ word: "Carl", counts: [2] });
    expect(readLearned(null)).toEqual(NOTHING_LEARNED);
  });

  test("learns which word followed which, and keeps the pairs when written and read back", () => {
    const learned = learnTyped(words, learnTyped(words, NOTHING_LEARNED, "", "Jag"), "Jag ", "hur");
    expect(learned.pairs).toEqual(new Map([["jag", new Map([["hur", 1]])]]));
    expect(readLearned(learnedJson(learned))).toEqual(learned);
    // After a sentence's end no word carries over.
    expect(learnTyped(words, NOTHING_LEARNED, "Jag. ", "hur").pairs.size).toBe(0);
  });

  test("a full store of pairs halves every count, and drops those at 0", () => {
    const pairsOf = (learned: Learned) =>
      [...learned.pairs].flatMap(([first, after]) =>
        [...after].map(([second, count]) => `${first} ${second} ${count}`),
      );
    const twice = ["har", "har"].reduce((known, word) => learn(known, word, { previous: "jag" }), NOTHING_LEARNED);
    const full = learn(twice, "hus", { previous: "ett" });
    expect(pairsOf(learn(full, "vet", { previous: "jag", pairLimit: 2 }))).toEqual(["jag har 1", "jag vet 1"]);
    expect(pairsOf(learn(full, "har", { previous: "jag", pairLimit: 2 }))).toEqual(["jag har 3", "ett hus 1"]);
  });

  test("a word learned after the previous one comes first after it", () => {
    const next = nextWordsOf(["jag	har det	30 20	100"]);
    const learned = ["hur", "hur"].reduce((known, word) => learn(known, word, { previous: "jag" }), NOTHING_LEARNED);
    expect(suggest({ words, next }, "jag ")).toEqual(["har", "det"]);
    // The fixture's table is tiny, so a learned pair must weigh more than on the phone.
    const model = { words, next, learned, pairScale: 5 };
    expect(suggest(model, "jag ")).toEqual(["hur", "har", "det"]);
    expect(suggest(model, "jag h")).toEqual(["hur", "har", "här"]);
    // Only after that word.
    expect(suggest(model, "det h")[0]).not.toBe("hur");
  });

  test("offers the same learned words as a store read back, as words come and go", () => {
    const typed = ["blorp", "blarg", "blorp", "bluff", "blarg", "blimp", "bluff", "blimp", "blorp"];
    let learned = NOTHING_LEARNED;
    for (const word of typed) {
      // Suggest before each word, so the store carries its index to the next.
      complete(words, "bl", { learned, limit: 5 });
      learned = learn(learned, word, { limit: 3 });
      const fresh = readLearned(learnedJson(learned));
      expect(complete(words, "bl", { learned, limit: 5 })).toEqual(complete(words, "bl", { learned: fresh, limit: 5 }));
    }
    // A word evicted each time it is new never reaches its second use.
    expect(complete(words, "bl", { learned, limit: 5 })).toEqual(["blorp", "blarg"]);
  });

  describe("forgetting", () => {
    const inBoth = ["jag", "the"].reduce(
      (known, previous, language) => learn(learn(known, "hus", { language, previous }), "hus", { language, previous }),
      NOTHING_LEARNED,
    );

    test("offers each language a word was learned in, and everywhere; one language is everywhere", () => {
      expect(forgettable(inBoth, "Hus")).toEqual([0, 1, "everywhere"]);
      expect(forgettable(typedTimes("hus", 2, NOTHING_LEARNED, 0), "hus")).toEqual(["everywhere"]);
      expect(forgettable(typedTimes("hus", 2), "hus")).toEqual(["everywhere"]);
      expect(forgettable(inBoth, "blorp")).toEqual([]);
    });

    test("in one language keeps the other's uses, and drops the pairs that lead to the word", () => {
      const left = forget(inBoth, "hus", 0);
      expect(left.words.get("hus")?.counts).toEqual([0, 0, 2]);
      expect(left.pairs.size).toBe(0);
      expect(complete(words, "hu", { learnedScale, learned: left, language: 0 })).toEqual(["hur", "huset", "hus"]);
    });

    test("everywhere drops the word and every pair it is in; a listed word stays listed", () => {
      const learned = learn(inBoth, "jag", { previous: "hus" });
      const left = forget(learned, "hus", "everywhere");
      expect(left.words.has("hus")).toBe(false);
      expect(left.pairs.size).toBe(0);
      expect(complete(words, "hu", { learned: left })).toContain("hus");
    });

    test("an unlisted word forgotten everywhere is no longer offered", () => {
      const learned = typedTimes("hulken", 3);
      expect(complete(words, "hu", { learnedScale, learned })).toContain("hulken");
      expect(complete(words, "hu", { learnedScale, learned: forget(learned, "hulken", "everywhere") })).not.toContain(
        "hulken",
      );
    });
  });

  test("an unlisted word learned after the previous one is offered from its second time", () => {
    const once = learn(NOTHING_LEARNED, "blorp", { previous: "jag" });
    expect(suggest({ words, learned: once }, "jag ")).toEqual([]);
    expect(suggest({ words, learned: learn(once, "blorp", { previous: "jag" }) }, "jag ")).toEqual(["blorp"]);
  });
});

describe("the next word", () => {
  const words = wordsOf([SWEDISH, ENGLISH]);
  const next = nextWordsOf(["jag\thar är vet\nhur\tmår är\n\nbad line", "hur\tare is\nthe\thouse"]);

  test("reads a table a word and its followers a line, and skips the rest", () => {
    expect(followersOf(next, "jag")).toEqual(["har", "är", "vet"]);
    expect(followersOf(next, "The")).toEqual(["house"]);
    expect(next.has("bad line")).toBe(false);
  });

  test("a word in two tables takes first the followers of the table it is more common in", () => {
    // "hur" is the second line of the first table and the first of the second.
    expect(followersOf(next, "hur")).toEqual(["are", "is", "mår", "är"]);
    expect(followersOf(nextWordsOf(["jag\thar är", "x\ty\njag\tcorps"]), "jag")).toEqual(["har", "är", "corps"]);
  });

  test("in a known language, only that table's followers, while it has the word", () => {
    expect(followersOf(next, "hur", 0)).toEqual(["mår", "är"]);
    expect(followersOf(next, "the", 0)).toEqual(["house"]);
  });

  test("with nothing typed, offers what follows the previous word", () => {
    expect(complete(words, "", { follows: followersOf(next, "jag") })).toEqual(["har", "är", "vet"]);
  });

  test("a follower that starts as typed comes before learned and listed words", () => {
    const learned = ["huset", "huset", "huset"].reduce<Learned>((known, word) => learn(known, word), NOTHING_LEARNED);
    expect(complete(words, "h", { learned, learnedScale: 10, follows: ["hus", "har"] })).toEqual([
      "hus",
      "har",
      "huset",
    ]);
  });

  test("offers each word once", () => {
    expect(complete(words, "hu", { follows: ["huset"] })).toEqual(["huset", "hus", "hur"]);
  });

  describe("with counts", () => {
    // After "jag", "har" follows 40 times in 100, "hus" 29 and "huset" once.
    const counted = nextWordsOf([
      [
        "jag\thar hus huset\t40 29 1\t100",
        "det\thär\t10\t100",
        "har\tdet\t5\t50",
        "hus\tär\t5\t50",
        "här\tdet\t2\t20",
        "huset\tär\t2\t10",
      ].join("\n"),
    ]);

    test("a follower is as much likelier as it is more common after the word than alone", () => {
      const likelier = likelierAfter(counted, "Jag");
      expect(likelier?.given.get("har")).toBeCloseTo(0.4);
      expect(likelier?.given.get("huset")).toBeCloseTo(0.01);
      expect(likelierAfter(next, "jag")).toBeUndefined();
      expect(likelierAfter(counted, "nej")).toBeUndefined();
    });

    test("leaves the rest to the other words", () => {
      expect(likelierAfter(counted, "jag")?.left).toBeCloseTo(0.3);
    });

    test("followers rank with the listed words by it, not all before them", () => {
      const context = { follows: followersOf(counted, "jag"), likelier: likelierAfter(counted, "jag"), language: 0 };
      // "huset" follows "jag" once in 100, a third as often as it comes alone:
      // the more common "hur" goes first. Without counts every follower does.
      expect(complete(words, "hu", context)).toEqual(["hus", "hur", "huset"]);
      expect(complete(words, "hu", { follows: context.follows, language: 0 })).toEqual(["hus", "huset", "hur"]);
      expect(complete(words, "", context)).toEqual(["har", "hus", "huset"]);
    });
  });

  test("the previous word is the one before the cursor's, parted by spaces or a comma", () => {
    expect(previousWord("jag ")).toBe("jag");
    expect(previousWord("Hej jag h")).toBe("jag");
    expect(previousWord("ja, det")).toBe("ja");
    expect(previousWord("Slut. Det")).toBe("");
    expect(previousWord("rad\nny")).toBe("");
    expect(previousWord("ensam")).toBe("");
  });
});

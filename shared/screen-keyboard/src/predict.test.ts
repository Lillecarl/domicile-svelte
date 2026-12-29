import { describe, expect, test } from "bun:test";

import { complete, suggests, wordBefore, wordsOf } from "./predict";

const SWEDISH = ["jag 900", "det 800", "här 700", "har 600", "hur 500", "huset 400", "hus 300", ""].join("\n");
const ENGLISH = ["the 900", "house 800", "how 700", "hus 1"].join("\n");

describe("completion", () => {
  const words = wordsOf([SWEDISH, ENGLISH]);

  test("offers the most common words that start as typed", () => {
    expect(complete(words, "hu")).toEqual(["hus", "hur", "huset"]);
  });

  test("a word in two lists takes its better rank", () => {
    // "hus" is 7th in Swedish but 4th in English.
    expect(complete(words, "hu", 10)).toEqual(["hus", "hur", "huset"]);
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
    expect(complete(words, "h", 2)).toEqual(["house", "här"]);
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

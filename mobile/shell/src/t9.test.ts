import { describe, expect, test } from "bun:test";

import { fold, nameRank, numberHas, t9, wordDigits } from "./t9";

const apps = ["Firefox", "Files", "Kärnan", "Visual Studio Code", "Camera", "Phone"].map((label) => ({ label }));
const contacts = [
  { name: "Åsa Öberg", numbers: ["+46 70-123 45 67"] },
  { name: "Bob", numbers: ["0731112222", "+46 8 555 000"] },
  { name: "Carl", numbers: [] },
];

describe("folding", () => {
  test("drops diacritics and case", () => {
    expect(fold("Kärnan ÅSA Öberg")).toBe("karnan asa oberg");
    expect(fold("Søren Ærø")).toBe("soren aero");
  });

  test("each word becomes its digits", () => {
    expect(wordDigits("Kärnan")).toEqual(["527626"]);
    expect(wordDigits("Visual Studio Code")).toEqual(["847825", "788346", "2633"]);
  });
});

describe("names", () => {
  test("match at the start of any word", () => {
    expect(nameRank("Kärnan", "527")).toBe(0);
    expect(nameRank("Visual Studio Code", "2633")).toBe(1);
    expect(nameRank("Visual Studio Code", "633")).toBeUndefined();
  });

  test("typing runs on across words", () => {
    expect(nameRank("Visual Studio Code", "847825788")).toBe(0);
  });
});

describe("numbers", () => {
  test("match anywhere, spelled nationally or internationally", () => {
    expect(numberHas("+46 70-123 45 67", "070123")).toBe(true);
    expect(numberHas("+46 70-123 45 67", "4670")).toBe(true);
    expect(numberHas("+46 70-123 45 67", "4567")).toBe(true);
    expect(numberHas("0731112222", "111")).toBe(true);
    expect(numberHas("0731112222", "999")).toBe(false);
  });

  test("a typed + matches from the start, either spelling", () => {
    expect(numberHas("+46 70-123 45 67", "+4670")).toBe(true);
    expect(numberHas("+46 70-123 45 67", "+4612")).toBe(false);
    expect(numberHas("0731112222", "+4673")).toBe(true);
    expect(numberHas("0731112222", "+4674")).toBe(false);
  });
});

describe("t9", () => {
  test("nothing typed finds nothing", () => {
    expect(t9("", apps, contacts)).toEqual({ apps: [], contacts: [] });
  });

  test("ranks a name's start first, then shorter names", () => {
    expect(t9("34", apps, contacts).apps.map(({ label }) => label)).toEqual(["Files", "Firefox"]);
  });

  test("finds apps by a later word", () => {
    expect(t9("2633", apps, contacts).apps.map(({ label }) => label)).toEqual(["Visual Studio Code"]);
  });

  test("finds contacts by folded name, with their first number", () => {
    const hits = t9("272", apps, contacts).contacts;
    expect(hits.map(({ contact }) => contact.name)).toEqual(["Åsa Öberg"]);
    expect(hits[0]?.number).toBe("+46 70-123 45 67");
    expect(t9("6237", apps, contacts).contacts.map(({ contact }) => contact.name)).toEqual(["Åsa Öberg"]);
  });

  test("finds contacts by number, with the number that matched", () => {
    const hits = t9("555", apps, contacts).contacts;
    expect(hits).toEqual([{ contact: contacts[1]!, number: "+46 8 555 000" }]);
  });

  test("a name match ranks before a number match", () => {
    const people = [
      { name: "Zed", numbers: ["0262000"] },
      { name: "Bob", numbers: [] },
    ];
    expect(t9("262", [], people).contacts.map(({ contact }) => contact.name)).toEqual(["Bob", "Zed"]);
  });

  test("short digit runs do not search numbers", () => {
    expect(t9("11", [], contacts).contacts).toEqual([]);
  });
});

import { describe, expect, test } from "bun:test";
import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";

import { firstPage, layoutOf } from "./layouts";
import {
  afterLetter,
  cased,
  markAfterPick,
  shiftFor,
  shiftPressed,
  startsSentence,
  tappedAsText,
  textBefore,
  wordDeletion,
} from "./typing";

const field = (
  text: string,
  cursor: number,
  hints: KeyboardField["hints"] = ["auto_capitalization"],
): KeyboardField => ({
  enabled: true,
  purpose: "normal",
  hints,
  surrounding: { text, cursor, anchor: cursor },
});

describe("shift", () => {
  test("one press shifts one letter, a quick second locks", () => {
    expect(shiftPressed("off", false)).toBe("once");
    expect(afterLetter("once")).toBe("off");
    expect(shiftPressed("once", true)).toBe("locked");
    expect(afterLetter("locked")).toBe("locked");
    expect(shiftPressed("once", false)).toBe("off");
    expect(shiftPressed("locked", true)).toBe("off");
  });

  test("cases a letter", () => {
    expect(cased("q", "once")).toBe("Q");
    expect(cased("q", "off")).toBe("q");
  });
});

describe("capitals at a sentence's start", () => {
  test("the cursor's offset counts UTF-8 bytes", () => {
    expect(textBefore(field("åb", 2))).toBe("å");
  });

  test("an empty field and after a full stop", () => {
    expect(startsSentence(field("", 0))).toBe(true);
    expect(startsSentence(field("Hi. ", 4))).toBe(true);
    expect(startsSentence(field("Hi", 2))).toBe(false);
    expect(startsSentence(field("Hi there", 3))).toBe(false);
  });

  test("only where the field asks for it", () => {
    expect(startsSentence(field("", 0, []))).toBe(false);
    expect(shiftFor(field("", 0, []), "locked")).toBe("locked");
    expect(shiftFor(field("", 0), "off")).toBe("once");
  });
});

describe("layouts", () => {
  test("a number field opens on digits", () => {
    expect(firstPage("pin")).toBe("digits");
    expect(firstPage("email")).toBe("letters");
  });

  test("an address field has a slash by its space", () => {
    const bottom = layoutOf("letters", "url").at(-1) ?? [];
    expect(bottom.some((key) => key.kind === "text" && key.text === "/")).toBe(true);
  });

  test("a phone field has plus, star and hash", () => {
    const texts = layoutOf("digits", "phone")
      .flat()
      .flatMap((key) => (key.kind === "text" ? [key.text] : []));
    expect(texts).toEqual(expect.arrayContaining(["+", "*", "#"]));
  });
});

describe("tap keys as text", () => {
  test("return commits a new line where the field asks for it", () => {
    expect(tappedAsText("Return", true)).toBe("\n");
  });

  test("return is a key press elsewhere, and backspace always is", () => {
    expect(tappedAsText("Return", false)).toBeUndefined();
    expect(tappedAsText("BackSpace", true)).toBeUndefined();
  });
});

describe("a mark after a picked word", () => {
  test("takes the space's place and puts one after itself", () => {
    expect(markAfterPick(",", "hej ")).toEqual({ delete: 1, commit: ", " });
    expect(markAfterPick("?", "vad sa du ")).toEqual({ delete: 1, commit: "? " });
  });

  test("other text, or no space before, types as it is", () => {
    expect(markAfterPick("a", "hej ")).toBeUndefined();
    expect(markAfterPick("-", "hej ")).toBeUndefined();
    expect(markAfterPick(",", "hej")).toBeUndefined();
  });
});

describe("a word delete", () => {
  const bytes = (text: string) => new TextEncoder().encode(text).length;

  test("removes the word before the cursor and the spaces after it", () => {
    expect(wordDeletion("jag är här")).toBe(bytes("här"));
    expect(wordDeletion("jag är  ")).toBe(bytes("är  "));
    expect(wordDeletion("it's")).toBe(bytes("it's"));
    expect(wordDeletion("rum 42")).toBe(bytes("42"));
  });

  test("removes one other character, with the spaces after it", () => {
    expect(wordDeletion("hej, ")).toBe(bytes(", "));
    expect(wordDeletion("😀")).toBe(bytes("😀"));
  });

  test("an empty field has nothing to remove", () => {
    expect(wordDeletion("")).toBe(0);
  });
});

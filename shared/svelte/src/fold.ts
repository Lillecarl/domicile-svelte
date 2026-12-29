// Letters NFKD does not split into a base letter and a mark.
const UNSPLIT: Readonly<Record<string, string>> = { ø: "o", æ: "ae", œ: "oe", ß: "ss", ł: "l", đ: "d", þ: "th" };

/** `text` in lower case, with diacritics and ligatures dropped: "Kärnan" is "karnan", "ﬁ" is "fi". */
export const fold = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[øæœßłđþ]/g, (letter) => UNSPLIT[letter] ?? letter);

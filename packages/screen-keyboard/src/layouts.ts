import type { ContentPurpose } from "@domicile-desktop/sdk/screen-keyboard";

/** A key's job: type text, tap a named key, or change the keyboard. */
export type Key =
  | {
      readonly kind: "text";
      readonly text: string;
      readonly width?: number;
      /** What a long press offers instead, first the one it picks. */
      readonly more?: readonly string[];
    }
  | {
      readonly kind: "tap";
      readonly key: string;
      readonly label: string;
      readonly width?: number;
      readonly repeats?: boolean;
    }
  | { readonly kind: "shift"; readonly width?: number }
  | { readonly kind: "page"; readonly to: Page; readonly label: string; readonly width?: number };

export type Page = "letters" | "symbols" | "more" | "digits";

/** The letter pages there are, by the language they type. */
export const LANGUAGES = ["english", "swedish"] as const;
export type Language = (typeof LANGUAGES)[number];

export type Layout = readonly (readonly Key[])[];

/**
 * What a long press on a key offers. The top letter row offers its digit
 * first, as Gboard does; letters offer their accented forms.
 */
const MORE: Readonly<Record<string, string>> = {
  q: "1",
  w: "2",
  e: "3éèêëē€",
  r: "4ř",
  t: "5þť",
  y: "6ýÿ",
  u: "7üúùûū",
  i: "8íìîïī",
  o: "9óòôõøœō",
  p: "0",
  a: "áàâãåäæā",
  s: "ßśš§",
  d: "ðď",
  g: "ğ",
  l: "ł",
  z: "žźż",
  c: "çćč",
  n: "ñńň",
  å: "áà",
  ä: "æá",
  ö: "øœó",
  ".": ",?!'\"-:;…",
  ",": ";:'\"",
  "/": "\\|:",
  "@": "#_",
  "1": "¹½⅓¼",
  "2": "²⅔",
  "3": "³¾",
  "0": "°∅",
  $: "€£¥¢₹",
  "#": "№",
  "%": "‰",
  "&": "§",
  "-": "–—_·",
  "+": "±",
  "(": "<[{",
  ")": ">]}",
  "*": "†★",
  '"': "“”„«»",
  "'": "‘’‚‹›",
  "!": "¡",
  "?": "¿",
  "=": "≠≈∞",
  "<": "≤«‹",
  ">": "≥»›",
};

const texts = (keys: string, width?: number): Key[] =>
  [...keys].map((text) => {
    const more = MORE[text];
    return {
      kind: "text",
      text,
      ...(width === undefined ? {} : { width }),
      ...(more === undefined ? {} : { more: [...more] }),
    };
  });

/** Keys with nothing on a long press, as on the number pad. */
const plain = (keys: string): Key[] => [...keys].map((text) => ({ kind: "text", text }));

const backspace: Key = { kind: "tap", key: "BackSpace", label: "⌫", width: 1.5, repeats: true };
const enter: Key = { kind: "tap", key: "Return", label: "⏎", width: 1.5 };
const space: Key = { kind: "text", text: " ", width: 5 };

/** What the bottom row holds beside space, by what the field takes. */
const extrasOf = (purpose: ContentPurpose): Key[] =>
  purpose === "url" ? texts("/.") : purpose === "email" ? texts("@.") : texts(",.");

/** The letter rows: Swedish adds å after p, and ö and ä after l, as its keyboards do. */
const ROWS: Readonly<Record<Language, readonly [string, string, string]>> = {
  english: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
  swedish: ["qwertyuiopå", "asdfghjklöä", "zxcvbnm"],
};

const LETTERS = (purpose: ContentPurpose, language: Language): Layout => {
  const [top, middle, bottom] = ROWS[language];
  return [
    texts(top),
    texts(middle),
    [{ kind: "shift", width: 1.5 }, ...texts(bottom), backspace],
    [
      { kind: "page", to: "symbols", label: "?123", width: 1.5 },
      ...extrasOf(purpose).slice(0, 1),
      space,
      ...extrasOf(purpose).slice(1),
      enter,
    ],
  ];
};

const SYMBOLS = (purpose: ContentPurpose): Layout => [
  texts("1234567890"),
  texts("@#$%&-+()/"),
  [{ kind: "page", to: "more", label: "=\\<", width: 1.5 }, ...texts("*\"':;!?"), backspace],
  [
    { kind: "page", to: "letters", label: "ABC", width: 1.5 },
    ...extrasOf(purpose).slice(0, 1),
    space,
    ...extrasOf(purpose).slice(1),
    enter,
  ],
];

const MORE_SYMBOLS: Layout = [
  texts("~`|•√π÷×¶∆"),
  texts("£€¥^°={}\\"),
  [{ kind: "page", to: "symbols", label: "?123", width: 1.5 }, ...texts("%©®™✓[]"), backspace],
  [{ kind: "page", to: "letters", label: "ABC", width: 1.5 }, ...texts("<"), space, ...texts(">"), enter],
];

const DIGITS = (purpose: ContentPurpose): Layout => [
  plain("123"),
  plain("456"),
  plain("789"),
  [
    ...(purpose === "phone"
      ? plain("+")
      : purpose === "number"
        ? plain(".")
        : [{ kind: "page", to: "letters", label: "ABC" } as const]),
    ...plain("0"),
    backspace,
  ],
  [...(purpose === "phone" ? plain("*#") : purpose === "number" ? plain("-,") : []), enter],
];

/** The page a field opens on: digits for a number, `passwordPage` for a password, letters for the rest. */
export const firstPage = (purpose: ContentPurpose, passwordPage: Page = "letters"): Page =>
  purpose === "digits" || purpose === "number" || purpose === "phone" || purpose === "pin"
    ? "digits"
    : purpose === "password"
      ? passwordPage
      : "letters";

export const layoutOf = (page: Page, purpose: ContentPurpose, language: Language = "english"): Layout =>
  page === "digits"
    ? DIGITS(purpose)
    : page === "symbols"
      ? SYMBOLS(purpose)
      : page === "more"
        ? MORE_SYMBOLS
        : LETTERS(purpose, language);

/**
 * Which of a popup's cells a finger at `x` picks: the one under it, or the
 * nearest end once it slides past either.
 */
export const pickAt = (x: number, cells: readonly { readonly left: number; readonly right: number }[]): number => {
  const under = cells.findIndex(({ left, right }) => x >= left && x < right);
  if (under !== -1) {
    return under;
  }
  const first = cells[0];
  return first !== undefined && x < first.left ? 0 : Math.max(0, cells.length - 1);
};

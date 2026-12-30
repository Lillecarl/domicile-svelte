import type { ContentPurpose } from "@domicile-desktop/sdk/screen-keyboard";

/** A key's job: type text, tap a named key, or change the keyboard. */
export type Key =
  | {
      readonly kind: "text";
      readonly text: string;
      readonly width?: number;
      /** What a long press offers instead, first the one it picks. */
      readonly more?: readonly string[];
      /**
       * The small characters in its top-left and top-right corners, empty for
       * none: a long press offers the top-right one first, then the top-left.
       */
      readonly corners?: readonly [string, string];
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
 * A letter key's corners, top-left then top-right. A long press offers the
 * top-right one first, preselected, then the top-left (domicile-svelte#154):
 * - top row: the digit first, as Gboard draws and picks it;
 * - middle and bottom rows: Gboard's long-press symbols first, so ( and )
 *   sit on neighbouring keys;
 * - top-left corners: the other characters code uses, with [ ], < > and { }
 *   on neighbouring keys.
 * Every one of {}[]()<>=;:'"`|\/~_-+*&^%$#@! is one long press away.
 */
const CORNERS: Readonly<Record<string, string>> = {
  q: "%1",
  w: "\\2",
  e: "|3",
  r: "=4",
  t: "[5",
  y: "]6",
  u: "<7",
  i: ">8",
  o: "{9",
  p: "}0",
  a: "~@",
  s: "`#",
  d: "€$",
  f: "^_",
  g: "/&",
  h: "§-",
  j: "°+",
  k: "£(",
  l: "¥)",
  ö: "÷±",
  ä: "™®",
  z: "×*",
  x: '«"',
  c: "©'",
  v: "…:",
  b: "–;",
  n: "¡!",
  m: "¿?",
};

/** What a long press on a key offers after its corners: accented letters, and kin of symbols. */
const MORE: Readonly<Record<string, string>> = {
  e: "éèêëē€",
  r: "ř",
  t: "þť",
  y: "ýÿ",
  u: "üúùûū",
  i: "íìîïī",
  o: "óòôõøœō",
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

/** Letter keys: their corners, then their accents, on a long press. */
const letters = (keys: string): Key[] =>
  [...keys].map((text) => {
    const [left = " ", right = " "] = [...(CORNERS[text] ?? "  ")];
    const corners = [left, right].map((each) => each.trim()) as [string, string];
    const more = [...corners.toReversed().filter((each) => each !== ""), ...(MORE[text] ?? "")];
    return {
      kind: "text",
      text,
      ...(corners.some((each) => each !== "") ? { corners } : {}),
      ...(more.length === 0 ? {} : { more }),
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
    letters(top),
    letters(middle),
    [{ kind: "shift", width: 1.5 }, ...letters(bottom), backspace],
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

/** Where a key's centre is, in key widths from the left edge and down from the top row's centre. */
export type Centre = { readonly x: number; readonly y: number };

/**
 * A row is as wide as the screen, so a row of fewer key widths has wider
 * keys; it is about 1.5 key widths high (measured on fp4: 60 px rows, 39 px
 * keys on the 11-key rows).
 */
const ROW_HEIGHT = 1.5;

/** The centre of each letter key on a language's letter page, by its letter. */
export const letterCentres = (language: Language): ReadonlyMap<string, Centre> => {
  const rows = LETTERS("normal", language).slice(0, 3);
  const widest = Math.max(...rows.map((row) => row.reduce((sum, key) => sum + (key.width ?? 1), 0)));
  return new Map(
    rows.flatMap((row, at) => {
      const scale = widest / row.reduce((sum, key) => sum + (key.width ?? 1), 0);
      let left = 0;
      return row.flatMap((key) => {
        const width = (key.width ?? 1) * scale;
        const centre = { x: left + width / 2, y: at * ROW_HEIGHT };
        left += width;
        return key.kind === "text" ? [[key.text, centre] as const] : [];
      });
    }),
  );
};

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
 * nearest once it slides past the ends, in whichever order the cells lie.
 */
export const pickAt = (x: number, cells: readonly { readonly left: number; readonly right: number }[]): number => {
  const away = cells.map(({ left, right }) => (x < left ? left - x : x >= right ? x - right + 1 : 0));
  return away.reduce((best, distance, at) => (distance < (away[best] ?? Infinity) ? at : best), 0);
};

/**
 * Where a popup of `count` cells of `cell` width goes for a key centred at
 * `centre`, in a board `width` wide: its first cell over the key, so the
 * preselected choice is under the finger, the rest to the right; or to the
 * left, the first rightmost, where the right has no room.
 */
export const popupPlace = (
  centre: number,
  cell: number,
  count: number,
  width: number,
  margin = 4,
): { readonly left: number; readonly reversed: boolean } => {
  const span = cell * count;
  const rightward = centre - cell / 2;
  if (rightward + span <= width - margin) return { left: Math.max(margin, rightward), reversed: false };
  const leftward = centre + cell / 2 - span;
  return leftward >= margin
    ? { left: Math.min(leftward, width - margin - span), reversed: true }
    : { left: Math.max(margin, Math.min(rightward, width - margin - span)), reversed: false };
};

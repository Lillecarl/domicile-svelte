import type { ContentPurpose } from "@domicile-desktop/sdk/screen-keyboard";

/** A key's job: type text, tap a named key, or change the keyboard. */
export type Key =
  | { readonly kind: "text"; readonly text: string; readonly width?: number }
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

export type Layout = readonly (readonly Key[])[];

const texts = (keys: string, width?: number): Key[] =>
  [...keys].map((text) => (width === undefined ? { kind: "text", text } : { kind: "text", text, width }));

const backspace: Key = { kind: "tap", key: "BackSpace", label: "⌫", width: 1.5, repeats: true };
const enter: Key = { kind: "tap", key: "Return", label: "⏎", width: 1.5 };
const space: Key = { kind: "text", text: " ", width: 5 };

/** What the bottom row holds beside space, by what the field takes. */
const extrasOf = (purpose: ContentPurpose): Key[] =>
  purpose === "url" ? texts("/.") : purpose === "email" ? texts("@.") : texts(",.");

const LETTERS = (purpose: ContentPurpose): Layout => [
  texts("qwertyuiop"),
  texts("asdfghjkl"),
  [{ kind: "shift", width: 1.5 }, ...texts("zxcvbnm"), backspace],
  [
    { kind: "page", to: "symbols", label: "?123", width: 1.5 },
    ...extrasOf(purpose).slice(0, 1),
    space,
    ...extrasOf(purpose).slice(1),
    enter,
  ],
];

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

const MORE: Layout = [
  texts("~`|•√π÷×¶∆"),
  texts("£€¥^°={}\\"),
  [{ kind: "page", to: "symbols", label: "?123", width: 1.5 }, ...texts("%©®™✓[]"), backspace],
  [{ kind: "page", to: "letters", label: "ABC", width: 1.5 }, ...texts("<"), space, ...texts(">"), enter],
];

const DIGITS = (purpose: ContentPurpose): Layout => [
  texts("123"),
  texts("456"),
  texts("789"),
  [
    ...(purpose === "phone"
      ? texts("+")
      : purpose === "number"
        ? texts(".")
        : [{ kind: "page", to: "letters", label: "ABC" } as const]),
    ...texts("0"),
    backspace,
  ],
  [...(purpose === "phone" ? texts("*#") : purpose === "number" ? texts("-,") : []), enter],
];

/** The page a field opens on: digits for a number, `passwordPage` for a password, letters for the rest. */
export const firstPage = (purpose: ContentPurpose, passwordPage: Page = "letters"): Page =>
  purpose === "digits" || purpose === "number" || purpose === "phone" || purpose === "pin"
    ? "digits"
    : purpose === "password"
      ? passwordPage
      : "letters";

export const layoutOf = (page: Page, purpose: ContentPurpose): Layout =>
  page === "digits"
    ? DIGITS(purpose)
    : page === "symbols"
      ? SYMBOLS(purpose)
      : page === "more"
        ? MORE
        : LETTERS(purpose);

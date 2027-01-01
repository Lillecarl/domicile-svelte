/**
 * The shell's look as Domicile token overrides, the shape of an
 * `option.theme`: the shell publishes them in `shell_options.theme`, and the
 * settings portal hands them to every app page as `theme-overrides`.
 *
 * - `colors`: each property {@link propertiesOf} makes, named without its
 *   leading `--`, as `ui-accent-normal`;
 * - `fonts`: `ui-font`, `ui-font-mono` and `ui-text-scale`, the text size
 *   setting's factor;
 * - `scheme`: `variant`, dark or light, for the page's `color-scheme`, and
 *   `slug`, for a page that draws the scheme's colours itself, as a terminal.
 */
import { isThemeOverrides, type ThemeOverrides, type ThemeValue } from "@domicile-desktop/sdk/options";

import { type Fonts, propertiesOf, TEXT_SCALE } from "./css";
import type { Theme, Variant } from "./tinted8";

/** The categories whose names are CSS custom properties less their `--`. */
const PROPERTY_CATEGORIES = ["colors", "fonts"] as const;

/** The tokens for `theme` worn in `fonts`. */
export const tokensOf = (theme: Theme, fonts: Fonts): ThemeOverrides => ({
  colors: Object.fromEntries(Object.entries(propertiesOf(theme)).map(([name, value]) => [name.slice(2), value])),
  fonts: {
    "ui-font": fonts.text,
    "ui-font-mono": fonts.mono,
    "ui-text-scale": String(fonts.scale ?? TEXT_SCALE.default),
  },
  scheme: { variant: theme.variant, slug: theme.slug },
});

/** `over` laid over `under`, token by token. */
export const mergedTokens = (under: ThemeOverrides, over: ThemeOverrides): ThemeOverrides => {
  const merged: Record<string, Record<string, ThemeValue>> = {};
  for (const tokens of [under, over]) {
    for (const [category, names] of Object.entries(tokens)) {
      merged[category] = { ...merged[category], ...names };
    }
  }
  return merged;
};

/** A token's value in a light or a dark page; a value per condition falls back to `base`. */
export const valueIn = (value: ThemeValue, light: boolean): string | undefined => {
  if (typeof value === "string") return value;
  const lit = light ? value._light : undefined;
  if (typeof lit === "string") return lit;
  if (lit !== undefined && lit.base !== undefined) return lit.base;
  return value.base;
};

/** What a page sets from `tokens`: custom properties, and the scheme's variant if they name one. */
export type PageLook = { readonly properties: Readonly<Record<`--${string}`, string>>; readonly variant?: Variant };

export const pageLookOf = (tokens: ThemeOverrides, light: boolean): PageLook => {
  const properties: Record<`--${string}`, string> = {};
  for (const category of PROPERTY_CATEGORIES) {
    for (const [name, value] of Object.entries(tokens[category] ?? {})) {
      const worn = valueIn(value, light);
      if (worn !== undefined) properties[`--${name}`] = worn;
    }
  }
  const variant = valueIn(tokens["scheme"]?.["variant"] ?? "", light);
  return variant === "dark" || variant === "light" ? { properties, variant } : { properties };
};

/** The scheme the shell wears, by tinted-theming's name, if the tokens name one. */
export const schemeSlugOf = (tokens: ThemeOverrides): string | undefined => {
  const slug = tokens["scheme"]?.["slug"];
  return typeof slug === "string" ? slug : undefined;
};

/** The monospace font family the shell wears, if the tokens name one. */
export const monoFontOf = (tokens: ThemeOverrides): string | undefined => {
  const mono = tokens["fonts"]?.["ui-font-mono"];
  return typeof mono === "string" ? mono : undefined;
};

/** Where a shell publishes its tokens: its `theme` option. */
export const TOKENS_PATH = ["shell_options", "theme"] as const;

/** A temporary change at {@link TOKENS_PATH}: `value` over `written`, the config file's own. */
export type TokensChange = { readonly value: unknown; readonly written: unknown };

/**
 * What a shell does about its published tokens. `file` is what the config file
 * sets, which wins over the shell's `own`; `publish` is the change to make, if
 * the one in force is not already the two merged.
 */
export const publishing = (
  change: TokensChange | undefined,
  given: unknown,
  own: ThemeOverrides,
): { readonly file: ThemeOverrides; readonly publish?: ThemeOverrides } => {
  const file = tokensIn(change === undefined ? given : change.written);
  const wanted = mergedTokens(own, file);
  const worn = tokensIn(change === undefined ? given : change.value);
  return sameTokens(worn, wanted) ? { file } : { file, publish: wanted };
};

const tokensIn = (value: unknown): ThemeOverrides => (isThemeOverrides(value) ? value : {});

/** Whether two sets of tokens are the same, whatever order their keys come in. */
export const sameTokens = (one: ThemeOverrides, other: ThemeOverrides): boolean => canonical(one) === canonical(other);

const canonical = (value: unknown): string =>
  typeof value === "object" && value !== null
    ? `{${Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, inner]) => `${JSON.stringify(key)}:${canonical(inner)}`)
        .join(",")}}`
    : JSON.stringify(value);

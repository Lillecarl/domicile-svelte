import schemes from "./schemes.json";
import type { Scheme } from "./tinted8";

/**
 * tinted-theming's schemes, by name. `bun run schemes <checkout>` writes them,
 * and keeps only those `paletteOf` reads; JSON's inferred type is a union of
 * every palette's literal keys, which no `Scheme` matches.
 */
export const SCHEMES = schemes as unknown as readonly Scheme[];

/** What the desk wears when the config names no scheme, or one that does not exist. */
export const DEFAULT_SCHEME = "catppuccin-mocha";

export const schemeNamed = (slug: string): Scheme | undefined => SCHEMES.find((scheme) => scheme.slug === slug);

/** The default scheme's light partner. */
export const DEFAULT_LIGHT_SCHEME = "catppuccin-latte";

/**
 * What an app's own page wears: the default scheme, or its light partner when
 * the desk asks pages for light. The shell's theme API does not reach an app.
 */
export const pageSchemeOf = (light: boolean): Scheme => {
  const slug = light ? DEFAULT_LIGHT_SCHEME : DEFAULT_SCHEME;
  const scheme = schemeNamed(slug);
  if (scheme === undefined) throw new Error(`${slug} is not in schemes.json`);
  return scheme;
};

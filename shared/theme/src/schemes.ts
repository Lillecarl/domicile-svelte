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

import { matching, type Source } from "@domicile-svelte/launcher";
import { SCHEMES, swatchOf, themeOf } from "@domicile-svelte/theme";

import type { DeskScheme } from "./commands";

/**
 * Every scheme as launcher rows. The chosen row paints the desk as a preview;
 * Enter keeps it, and closing without one puts back what was worn before.
 */
export const themeSource = (theme: DeskScheme): Source => {
  const before = theme.chosen;
  // The worn scheme first, so opening the picker previews nothing new.
  const rows = SCHEMES.map((scheme) => ({ scheme, icon: swatchOf(themeOf(scheme)) })).sort(
    (a, b) => Number(b.scheme.slug === theme.worn) - Number(a.scheme.slug === theme.worn),
  );
  return {
    search: (query) =>
      matching(rows, query, ({ scheme }) => [scheme.name, scheme.slug, scheme.variant]).map(({ scheme, icon }) => {
        // The config's scheme is worn as the config's, with its accent colour.
        const wear = () => {
          theme.chosen = scheme.slug === theme.configured ? undefined : scheme.slug;
        };
        return {
          key: `theme:${scheme.slug}`,
          label: scheme.name,
          detail: `${scheme.variant} · ${scheme.system}${scheme.slug === theme.configured ? " · the config's" : ""}`,
          icon,
          preview: wear,
          run: wear,
        };
      }),
    cancel: () => {
      theme.chosen = before;
    },
  };
};

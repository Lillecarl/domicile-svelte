import type { ThemeOverrides } from "@domicile-desktop/sdk/options";
import { type ThemeOverridesDesktop, watchThemeOverrides } from "@domicile-desktop/sdk/theme-overrides";
import { failed } from "@domicile-svelte/svelte";
import { MediaQuery } from "svelte/reactivity";

import { fontsOf, MONO_FONT, PHONE_FAMILY, paint } from "./css";
import { pageSchemeOf, schemeNamed } from "./schemes";
import { monoFontOf, pageLookOf, schemeSlugOf } from "./shell-tokens";
import { type Scheme, themeOf } from "./tinted8";

// One app to a page: the tokens its shell publishes, once followShellTokens reads them.
let shellTokens = $state.raw<ThemeOverrides>();

/**
 * Follows the tokens the shell publishes through the settings portal, for
 * {@link followPageTheme}, until the returned function is called. Call it once,
 * from the app's `main`.
 */
export const followShellTokens = (domicile: ThemeOverridesDesktop): (() => void) =>
  watchThemeOverrides(domicile, (read) =>
    read.match({
      Ok: (tokens) => {
        shellTokens = tokens;
      },
      Err: failed("[theme] the shell's tokens"),
    }),
  );

/** What a page wears: the shell's scheme and monospace font, or the page's own until the shell names them. */
export type PageTheme = { readonly scheme: Scheme; readonly mono: string };

/**
 * Paint an app's own page for as long as the calling component lives: the
 * scheme `pageSchemeOf` picks, turning as the desk turns pages light or dark,
 * with the shell's tokens over it once {@link followShellTokens} has them.
 * Call it while a component initialises, and render Root beside it.
 */
export const followPageTheme = (family = PHONE_FAMILY): PageTheme => {
  const light = new MediaQuery("(prefers-color-scheme: light)");
  $effect(() => {
    const root = document.documentElement;
    paint(root, themeOf(pageSchemeOf(light.current)), fontsOf({ text: family, mono: "" }));
    if (shellTokens === undefined) return;
    const look = pageLookOf(shellTokens, light.current);
    for (const [name, value] of Object.entries(look.properties)) root.style.setProperty(name, value);
    if (look.variant !== undefined) root.style.colorScheme = look.variant;
  });
  return {
    get scheme() {
      const slug = shellTokens === undefined ? undefined : schemeSlugOf(shellTokens);
      return (slug === undefined ? undefined : schemeNamed(slug)) ?? pageSchemeOf(light.current);
    },
    get mono() {
      return (shellTokens === undefined ? undefined : monoFontOf(shellTokens)) ?? MONO_FONT;
    },
  };
};

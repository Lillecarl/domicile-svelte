import type { Domicile } from "@domicile-desktop/sdk/shell";
import { watch } from "@domicile-svelte/svelte";
import { untrack } from "svelte";

import type { ThemeOverrides } from "@domicile-desktop/sdk/options";

import { type AppStyle, appVariant } from "./app-look";
import { type Fonts, fontsOf, paint } from "./css";
import { DEFAULT_SCHEME, schemeNamed } from "./schemes";
import { pageLookOf } from "./shell-tokens";
import { type Scheme, type Theme, themeOf } from "./tinted8";

const fallback: Scheme =
  schemeNamed(DEFAULT_SCHEME) ??
  (() => {
    throw new Error(`${DEFAULT_SCHEME} is not in schemes.json`);
  })();

/**
 * The desk's colours: the config's scheme, or the one the shell chose until it
 * restarts. The config's accent colour goes with the config's scheme only; a
 * chosen scheme brings its own.
 */
export class DeskTheme {
  /** The `scheme` shell option. */
  configured = $state(DEFAULT_SCHEME);
  /** A scheme the shell chose over the config's, until it restarts. */
  chosen = $state<string>();
  readonly #accent: () => string | undefined = () => undefined;

  readonly scheme: Scheme = $derived(
    (this.chosen === undefined ? undefined : schemeNamed(this.chosen)) ?? schemeNamed(this.configured) ?? fallback,
  );
  readonly theme: Theme = $derived(themeOf(this.scheme, this.chosen === undefined ? this.#accent() : undefined));

  /** `accent` reads the config's `accent_color`, if any. */
  constructor(accent?: () => string | undefined) {
    if (accent !== undefined) this.#accent = accent;
  }

  get worn(): string {
    return this.scheme.slug;
  }
}

/**
 * The desk's theme, worn for as long as the calling component lives: it paints
 * the shell's page in the font `families` names per role, turns the desk light or dark for pages and apps,
 * and follows the config's `accent_color`. `over` names token overrides the
 * shell's page wears over its own, such as the config's `theme` option.
 * `style` picks the light or dark apps get, which may differ from the scheme's. Call
 * it while a component initialises.
 */
export const followDeskTheme = (
  domicile: Pick<Domicile, "theme" | "appearance">,
  families: () => Fonts,
  over: () => ThemeOverrides = () => ({}),
  style: () => AppStyle = () => "scheme",
): DeskTheme => {
  const accent = watch(domicile.appearance, "change", () => {
    try {
      return domicile.appearance.accentColor;
    } catch (error) {
      console.error("[theme] the config's accent_color:", error);
      return undefined;
    }
  });
  const desk = new DeskTheme(() => accent.current);
  $effect(() => {
    const root = document.documentElement;
    paint(root, desk.theme, fontsOf(families()));
    const look = pageLookOf(over(), desk.theme.variant === "light");
    for (const [name, value] of Object.entries(look.properties)) root.style.setProperty(name, value);
  });
  $effect(() => {
    const variant = appVariant(style(), desk.theme);
    untrack(() => {
      if (domicile.theme.current !== variant) domicile.theme.set(variant);
    });
  });
  // Windows turn once the shell has captured its old frame, for a wipe. No
  // shell here draws one, so windows turn at once rather than after domicile's
  // one-second wait.
  $effect(() =>
    domicile.theme.on("change", () => {
      const turned = domicile.theme.current;
      if (turned !== undefined) domicile.theme.captured(turned);
    }),
  );
  return desk;
};

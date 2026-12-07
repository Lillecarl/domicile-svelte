import { DEFAULT_SCHEME, schemeNamed } from "./schemes";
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
  /** The `theme` shell option. */
  configured = $state(DEFAULT_SCHEME);
  /** A scheme the shell chose over the config's, until it restarts. */
  chosen = $state<string>();
  /** The config's `accent_color`, if any. */
  accent = $state<string>();

  readonly scheme: Scheme = $derived(
    (this.chosen === undefined ? undefined : schemeNamed(this.chosen)) ?? schemeNamed(this.configured) ?? fallback,
  );
  readonly theme: Theme = $derived(themeOf(this.scheme, this.chosen === undefined ? this.accent : undefined));

  get worn(): string {
    return this.scheme.slug;
  }
}

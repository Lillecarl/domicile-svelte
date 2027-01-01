/**
 * Hands the shell's look to apps: its tokens for Domicile's own apps, and the
 * config's `theme` settings that every other app reads through the settings
 * portal. Both are temporary changes of the config, which end with the desktop
 * or when the config file changes them, so each start and each config change
 * publishes again.
 */
import type { ThemeOverrides } from "@domicile-desktop/sdk/options";
import type { Domicile } from "@domicile-desktop/sdk/shell";
import { failed, watch } from "@domicile-svelte/svelte";

import { type ThemeChange, themeEdits } from "./app-look";
import { publishing, TOKENS_PATH } from "./shell-tokens";

/** Keep `own` published in the shell's `theme` option, under what the config file sets there. */
export class PublishedTokens {
  /** The config file's own tokens, which win over the shell's. */
  file = $state.raw<ThemeOverrides>({});

  /** Call it while a component initialises. */
  constructor(domicile: Pick<Domicile, "config" | "shell">, own: () => ThemeOverrides) {
    const given = watch(domicile.shell, "optionschange", () => domicile.shell.options);
    const publish = async (tokens: ThemeOverrides, theme: unknown) => {
      const change = (await domicile.config.overrides()).find(
        ({ path }) => path.length === TOKENS_PATH.length && TOKENS_PATH.every((key, at) => path[at] === key),
      );
      const decided = publishing(change, theme, tokens);
      this.file = decided.file;
      if (decided.publish !== undefined) await domicile.config.setOverride(TOKENS_PATH, decided.publish);
    };
    // One at a time: each reads what the one before it wrote.
    let published = Promise.resolve();
    $effect(() => {
      const options = given.current;
      if (options === undefined) return;
      const tokens = own();
      const theme = options["theme"];
      published = published.then(() => publish(tokens, theme)).catch(failed("[theme] the shell's tokens"));
    });
  }
}

/** Keep `changes` laid over the config's `theme` section. Call it while a component initialises. */
export const applyThemeChanges = (
  domicile: Pick<Domicile, "config" | "shell">,
  changes: () => readonly ThemeChange[],
): void => {
  const given = watch(domicile.shell, "optionschange", () => domicile.shell.options);
  const apply = async (wanted: readonly ThemeChange[]) => {
    const edits = themeEdits(wanted, await domicile.config.overrides());
    if (edits.reset.length > 0) await domicile.config.resetOverrides(edits.reset);
    for (const { path, value } of edits.set) await domicile.config.setOverride(path, value);
  };
  let applied = Promise.resolve();
  $effect(() => {
    if (given.current === undefined) return;
    const wanted = changes();
    applied = applied.then(() => apply(wanted)).catch(failed("[theme] other apps' look"));
  });
};

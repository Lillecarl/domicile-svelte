import { defineOptions, option } from "@domicile-desktop/sdk/options";
// Not the package index: the build reads this module, and Vite's config loader
// cannot load the index's Svelte components.
import { DEFAULT_SCHEME } from "@domicile-svelte/theme/schemes";
import { DEFAULT_SEARCH } from "@domicile-svelte/windows/address";

/** What `shell_options` in the config sets, such as `{ "theme": "nord" }`. */
export const options = defineOptions({
  theme: option.text(
    "The colour scheme, by tinted-theming's name for it, such as catppuccin-mocha, nord or gruvbox-light-medium",
    DEFAULT_SCHEME,
  ),
  search: option.text("Search engine, with %s where the words go", DEFAULT_SEARCH),
});

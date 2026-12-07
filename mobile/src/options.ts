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
  statusHeight: option.number(
    "The status bar's height, in pixels: at least the camera notch's, which nothing is drawn under",
    36,
    { min: 16, max: 120 },
  ),
  cornerInset: option.number(
    "How far the status bar's items keep from the screen's sides, in pixels, clear of its rounded corners",
    24,
    { min: 0, max: 80 },
  ),
  pinPad: option.toggle("Whether the lock screen draws a number pad, for a PIN", false),
  pinLength: option.number("Unlock as soon as the PIN is this long; 0 waits for the unlock key", 0, { min: 0, max: 64 }),
});

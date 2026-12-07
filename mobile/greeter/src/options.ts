import { defineOptions, option } from "@domicile-desktop/sdk/options";
// Not the package index: the build reads this module, and Vite's config loader
// cannot load the index's Svelte components.
import { LANGUAGES } from "@domicile-svelte/screen-keyboard/layouts";

/** What `shell_options` in the greeter's config sets, such as `{ "pinPad": true, "pinLength": 4 }`. */
export const options = defineOptions({
  keyboardLanguage: option.choice("The on-screen keyboard's letters: swedish adds å, ä and ö", LANGUAGES, "english"),
  keyboardLongPressMs: option.number(
    "How long an on-screen key is held before it offers its other characters, such as é on e, in ms",
    300,
    { min: 100, max: 2000 },
  ),
  pinPad: option.toggle(
    "Whether the keyboard opens on the number pad for a passphrase; its ABC key goes to the letters",
    false,
  ),
  pinLength: option.number(
    "Log in as soon as the passphrase is this long, for a PIN of fixed length; 0 waits for Enter",
    0,
    {
      min: 0,
      max: 64,
    },
  ),
});

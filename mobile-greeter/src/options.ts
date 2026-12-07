import { defineOptions, option } from "@domicile-desktop/sdk/options";

/** What `shell_options` in the greeter's config sets, such as `{ "pinPad": true, "pinLength": 4 }`. */
export const options = defineOptions({
  pinPad: option.toggle("Whether the keyboard opens on the number pad for a passphrase; its ABC key goes to the letters", false),
  pinLength: option.number("Log in as soon as the passphrase is this long, for a PIN of fixed length; 0 waits for Enter", 0, {
    min: 0,
    max: 64,
  }),
});

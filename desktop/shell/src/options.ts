import { defineOptions, option } from "@domicile-desktop/sdk/options";
// Not the package index: the build reads this module, and Vite's config loader
// cannot load the index's Svelte components.
import { TEXT_SCALE } from "@domicile-svelte/theme/css";
import { DEFAULT_SCHEME } from "@domicile-svelte/theme/schemes";
import { DEFAULT_SEARCH } from "@domicile-svelte/browser/address";

import { DEFAULT_GESTURES } from "./gestures";

/** What `shell_options` in the config sets, such as `{ "search": "https://duckduckgo.com/?q=%s" }`. */
export const options = defineOptions({
  scheme: option.text(
    "The colour scheme, by tinted-theming's name for it, such as catppuccin-mocha, nord or gruvbox-light-medium; `domicile send-shell theme list` prints every one. Its light or dark goes to pages and apps too",
    DEFAULT_SCHEME,
  ),
  theme: option.theme(
    'Token overrides for the shell\'s apps: colors and fonts by CSS custom property less its --, such as { colors: { "ui-accent-normal": "orange" } }. The shell lays its own colours and fonts under them and publishes the result through the settings portal',
  ),
  font: option.text(
    'The font family of the bar, the dialogs and the shell\'s own windows, as CSS names it, such as "Inter" or "Iosevka", sans-serif. Hack Nerd Font follows it for the icons; empty for Hack Nerd Font alone',
    "",
  ),
  monoFont: option.text(
    'The monospace font family, for terminals, code and logs, as CSS names it, such as "Iosevka". Hack Nerd Font Mono follows it; empty for Hack Nerd Font Mono alone',
    "",
  ),
  textScale: option.number(
    "How large the text of the shell and of other apps is, as a factor of its own size, such as 1.3; the arrow keys on the bar keep theirs. Other apps get it as the config's theme.text_scale_percent, which stands at 1",
    TEXT_SCALE.default,
    { min: TEXT_SCALE.min, max: TEXT_SCALE.max },
  ),
  appFonts: option.toggle(
    "Give other apps `font`, if it names one, and the shell's monospace font, as the config's theme.font_name and theme.monospace_font_name; off leaves the config's",
    true,
  ),
  search: option.text("Search engine, with %s where the words go", DEFAULT_SEARCH),
  omitApps: option.list(
    "Desktop file IDs the launcher leaves out, a glob a line, as manganese's applications.omit: `!` takes one back and the last match wins, such as `domicile-shutdown.desktop`",
    [],
  ),
  suggest: option.text(
    "Search suggestions as words are typed, with %s where they go, such as https://kagi.com/api/autosuggest?q=%s; empty for none",
    "",
  ),
  gio: option.text(
    "The gio program the file browser trashes, renames, copies and moves with: a path, or a name on PATH",
    "gio",
  ),
  wallpaper: option.text(
    "A picture behind the windows, by its absolute path; one an app sets through the Wallpaper portal wins. Empty for none",
    "",
  ),
  wallpaperFit: option.choice(
    "How `wallpaper` fills a screen: cover crops it to fill the screen, as a photo wants; centred draws it whole in the middle, 60% of the screen's shorter side wide, on the theme's background, as a logo wants",
    ["cover", "centred"],
    "cover",
  ),
  chase: option.toggle(
    "Nix, Python and Chromium icons chase and eat each other on the wallpaper and the lock screen, around the windows",
    true,
  ),
  floating: option.list(
    "Client windows that open floating, besides dialogs: an app id pattern, or `APP | TITLE`, each a regular expression",
    [],
  ),
  nightLight: {
    schedule: option.choice(
      "When the night light comes on by itself: from sunset to sunrise where the time zone's city is, between `from` and `to`, or only by hand",
      ["off", "sunset to sunrise", "custom"],
      "off",
    ),
    from: option.text(
      "When a custom night starts, as HH:MM; also sunset to sunrise's on a day the sun does not set",
      "22:00",
    ),
    to: option.text("When a custom night ends, as HH:MM", "07:00"),
    warmth: option.number("How warm the night light is, from 0 to 100; 25 is about 4000K, 50 about 3000K", 25, {
      min: 0,
      max: 100,
    }),
  },
  screens: option.list(
    "Each monitor's settings: its name, or * for every one, then key=value pairs; a later line wins. role=main gives it the launcher, the dialogs and the full bar, and role=off a bar of its own; each has its own workspaces. bar=a,b lists its bar items, in the order each side shows them, of idle, workspaces, keymap, navigate, title, agents, capturing, camera, microphone, monitor, media, volume, drives, network, bluetooth, battery, power-profile, night-light, downloads, extensions, tray, cast, notifications, clock and power; an off monitor's default is workspaces,title,clock",
    [],
  ),
  gestures: option.list(
    "Touchpad and touchscreen gestures, each a gesture then the shell command it runs once the gesture ends, such as `swipe:4:up overview open`. A gesture is swipe, pinch or hold with a finger count of three or more and directions, as swipe:3:up+left or pinch:4:inward, or edge:left, right, top or bottom for one finger in from a touchscreen's edge",
    DEFAULT_GESTURES,
  ),
  tabWidth: option.number("Narrowest a stack's tab gets, in pixels, before the strip takes another row", 120, {
    min: 40,
    max: 2000,
  }),
});

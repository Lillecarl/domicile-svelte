import { defineOptions, option } from "@domicile-desktop/sdk/options";
import { LANGUAGES } from "@domicile-svelte/screen-keyboard/layouts";
import { CORRECT_FROM, CORRECTION_STRENGTHS } from "@domicile-svelte/screen-keyboard/tuning";
// Not the package index: the build reads this module, and Vite's config loader
// cannot load the index's Svelte components.
import { APP_ACCENTS, APP_STYLES } from "@domicile-svelte/theme/app-look";
import { PHONE_FAMILY, TEXT_SCALE } from "@domicile-svelte/theme/css";
import { DEFAULT_SCHEME } from "@domicile-svelte/theme/schemes";
import { DEFAULT_SEARCH } from "@domicile-svelte/browser/address";

import { LOCK_MODES } from "./lock-notices";
import { COMBO_ACTIONS, opensApp } from "./side-keys";

const DOES = `${COMBO_ACTIONS.join(", ")}, or ${opensApp("<desktop file ID>")} to open an app`;

/** The thumb the one-sided controls sit under. */
export const HANDS = ["right", "left"] as const;
/** The bottom row's order: only Back and Recents swap, Home stays in the middle. */
export const NAV_ORDERS = ["back-home-recents", "recents-home-back"] as const;
export type Hand = (typeof HANDS)[number];
/** A vibration's strength in percent of feedbackd's own; above 100 is capped where the motor's full strength is. */
const STRENGTH = { min: 0, max: 200 };

/** What `shell_options` in the config sets, such as `{ "scheme": "nord" }`. */
export const options = defineOptions({
  scheme: option.text(
    "The colour scheme, by tinted-theming's name for it, such as catppuccin-mocha, nord or gruvbox-light-medium",
    DEFAULT_SCHEME,
  ),
  theme: option.theme(
    'Token overrides for the shell\'s apps: colors and fonts by CSS custom property less its --, such as { colors: { "ui-accent-normal": "orange" } }. The shell lays its own colours and fonts under them and publishes the result through the settings portal',
  ),
  textScale: option.number(
    "How large the text of the shell and of other apps is, as a factor of its own size, such as 1.3; keys and the status bar keep theirs. Other apps get it as the config's theme.text_scale_percent, which stands at 1",
    TEXT_SCALE.default,
    { min: TEXT_SCALE.min, max: TEXT_SCALE.max },
  ),
  font: option.text(
    'The font family of the status bar, the drawer and the shell\'s own screens, as CSS names it, such as "Inter", sans-serif. Hack Nerd Font follows it for the icons; empty for Hack Nerd Font alone',
    PHONE_FAMILY,
  ),
  monoFont: option.text(
    'The monospace font family, for terminals, code and logs, as CSS names it, such as "Iosevka". Hack Nerd Font Mono follows it; empty for Hack Nerd Font Mono alone',
    "",
  ),
  appStyle: option.choice(
    "Light or dark for other apps, through the settings portal: the colour scheme's, or one of the two",
    APP_STYLES,
    "scheme",
  ),
  appAccent: option.choice(
    "The accent colour for the shell and other apps: the colour scheme's, the config's theme.accent_color, or a colour of the scheme's palette",
    APP_ACCENTS,
    "scheme",
  ),
  appHighContrast: option.toggle("Ask other apps for high contrast, as the config's theme.contrast", false),
  appReducedMotion: option.toggle(
    "Ask other apps to keep animation to a minimum, as the config's theme.reduced_motion",
    false,
  ),
  appFonts: option.toggle(
    "Give other apps the shell's fonts, as the config's theme.font_name and theme.monospace_font_name; off leaves the config's",
    true,
  ),
  search: option.text("Search engine, with %s where the words go", DEFAULT_SEARCH),
  omitApps: option.list(
    "Desktop file IDs the launcher leaves out, a glob a line, as manganese's applications.omit: `!` takes one back and the last match wins, such as `domicile-shutdown.desktop`",
    [],
  ),
  wordLists: option.list(
    "Word frequency lists the keyboard completes words from, a path a line: each line of a list is a word and its count, most common first, such as OpenSubtitles' (hermitdave/FrequencyWords); none suggests nothing",
    [],
  ),
  wordListLanguages: option.list(
    "The language of each word list, in the same order, as a language tag a line, such as `sv`: the keyboard names them when it offers to forget a word learned in more than one",
    [],
  ),
  nextWordTables: option.list(
    "Next-word tables the keyboard suggests the following word from, a path a line: each line of a table is a word, a tab, the words that most often follow it, best first, separated by spaces, and optionally a tab, how often each followed it, a tab, and how often any word did; none suggests no next word",
    [],
  ),
  learnWords: option.toggle(
    "Whether the keyboard learns the words typed, each in its language, and suggests them more the more they are used; kept on this phone only, and turning it off forgets them",
    true,
  ),
  allow: option.list(
    "Permissions a site or app has with no prompt, a line each: its origin, then the permissions, such as `domicile://app-<id> camera microphone`",
    [],
  ),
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
  notchWidth: option.number(
    "How wide the camera notch at the top's centre is, in pixels: the status bar keeps its items clear of it",
    0,
    { min: 0, max: 200 },
  ),
  insetsAtScale: option.number(
    "The screen scale statusHeight, cornerInset and notchWidth are measured at; they keep their size on the screen at any display size. 0 takes them as they are",
    0,
    { min: 0, max: 8 },
  ),
  hand: option.choice(
    "Which thumb the one-sided controls sit under: the home screen's keypad and all-apps buttons, and the shade's edit button",
    HANDS,
    "right",
  ),
  keyboardLanguage: option.choice("The on-screen keyboard's letters: swedish adds å, ä and ö", LANGUAGES, "english"),
  keyboardLongPressMs: option.number(
    "How long an on-screen key is held before it offers its other characters, such as é on e, in ms",
    300,
    { min: 100, max: 2000 },
  ),
  keyboardSuggestions: option.number("How many words the keyboard's strip offers at once", 3, { min: 1, max: 5 }),
  keyboardNextWords: option.toggle(
    "Whether the keyboard offers the words likely to come next, from the next-word tables and the pairs it learned, before a word is begun",
    true,
  ),
  keyboardCorrect: option.toggle(
    "Whether the keyboard's strip offers the word a typo was meant to be, one slipped key, missed, doubled or swapped letter away; nothing typed is replaced",
    true,
  ),
  keyboardCorrection: option.choice(
    "How readily the keyboard offers a correction over a word that starts as typed: cautious, balanced or eager",
    CORRECTION_STRENGTHS,
    "balanced",
  ),
  keyboardCorrectFrom: option.number("The fewest letters typed before the keyboard offers corrections", CORRECT_FROM, {
    min: 2,
    max: 8,
  }),
  keyboardDeleteWords: option.toggle(
    "Whether a held backspace deletes whole words once held 0.7 s, in a field that says its text",
    true,
  ),
  keyboardMarkAfterPick: option.toggle(
    "Whether a mark such as . or , typed right after a picked word takes the place of the space the pick added",
    true,
  ),
  navOrder: option.choice(
    "The order of the phone's bottom buttons: Back and Recents swap sides, Home stays in the middle",
    NAV_ORDERS,
    "back-home-recents",
  ),
  volumeDownPower: option.text(`What Volume Down and Power held together do: ${DOES}`, "screenshot"),
  volumeUpPower: option.text(`What Volume Up and Power held together do: ${DOES}`, "explode"),
  volumeUpDown: option.text(`What Volume Up and Volume Down held together do: ${DOES}`, "none"),
  powerTwice: option.text(`What Power pressed twice quickly does: ${DOES}`, "none"),
  wallpaper: option.text("A picture for the home screen, by its absolute path; empty for none", ""),
  showTouches: option.toggle("Draw a circle under each finger on the screen, as Android's developer option", false),
  pinPad: option.toggle(
    "Whether the lock screen draws a number pad, for a PIN; without it only a hardware keyboard types the passphrase",
    false,
  ),
  lockDelaySeconds: option.number(
    "How long the screen stays dark, by the power key or with nobody at it, before the session locks, in seconds: a press within it brings back the open session",
    5,
    { min: 0, max: 300 },
  ),
  dimAfterSeconds: option.number(
    "How long without input before the screen dims, in seconds; 0, or a time not shorter than screenOffAfterSeconds, never dims",
    20,
    { min: 0, max: 300 },
  ),
  screenOffAfterSeconds: option.number(
    "How long without input before the screen turns off, in seconds; Domicile's own blank timeout stays as a backstop",
    30,
    { min: 1, max: 590 },
  ),
  lockedScreenOffAfterSeconds: option.number(
    "How long without input before the lock screen turns off, in seconds",
    10,
    { min: 1, max: 60 },
  ),
  answerLocked: option.toggle(
    "Whether a call is answered, declined and hung up on the lock screen; off, the lock screen shows who calls and the phone must be unlocked first",
    true,
  ),
  lockNotifications: option.choice(
    "How much the lock screen shows of a notification that comes while locked: none of it, its app, its app and title, or those with its text on a tap, which whoever holds the phone can do",
    LOCK_MODES,
    "app",
  ),
  lockNotificationApps: option.list(
    "Apps that lockNotifications does not hold for, a line each: none, app, title or text, then the name the app sends its notifications under, such as `title Messages`",
    [],
  ),
  pinLength: option.number("Unlock as soon as the PIN is this long; 0 waits for the unlock key", 0, {
    min: 0,
    max: 64,
  }),
  feedbackTheme: option.text(
    "feedbackd's default theme, by its absolute path, such as /run/current-system/sw/share/feedbackd/themes/default.json: the vibrations the strengths below scale. Empty leaves feedbackd's theme alone; GSettings must name the theme domicile",
    "",
  ),
  vibrateKeys: option.number("Key and button taps' vibration, in percent of feedbackd's", 100, STRENGTH),
  vibrateCalls: option.number("An incoming call's vibration, in percent of feedbackd's", 100, STRENGTH),
  vibrateNotifications: option.number(
    "Messages' and notifications' vibration, in percent of feedbackd's",
    100,
    STRENGTH,
  ),
  vibrateAlarms: option.number("Alarms' and timers' vibration, in percent of feedbackd's", 100, STRENGTH),
});

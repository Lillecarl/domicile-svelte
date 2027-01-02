/**
 * The phone's settings: each shell option on the page it belongs on, with a
 * title, a short line and the control that suits it, plus the settings the
 * shell keeps itself, such as display size.
 */
import { type Option, type OptionValues, optionProblem } from "@domicile-desktop/sdk/options";
import {
  mdAntenna,
  mdChartBar,
  mdDeveloperBoard,
  mdGestureTapButton,
  mdHomeOutline,
  mdInformationOutline,
  mdKeyboardOutline,
  mdLockOutline,
  mdMonitor,
  mdShieldLockOutline,
  mdVibrate,
} from "@domicile-svelte/theme/glyphs";
import {
  MODE_NAMES,
  type Modes,
  preferredChoices,
  apnRefused,
  type DataSettings,
  type DataValues,
  differs,
  SimChange,
  type SimLock,
  switchable,
  toggled,
  withPreferred,
} from "@domicile-svelte/modem";
import { PICTURE_EXTENSIONS } from "@domicile-svelte/portals";
import { PHONE_FAMILY } from "@domicile-svelte/theme/css";
import { SCHEMES } from "@domicile-svelte/theme/schemes";

import type { About } from "../about";
import { LARGEST, SMALLEST, STEP } from "../display-size";
import { TEXT_SCALE } from "@domicile-svelte/theme/css";
import { fontChoices, type InstalledFonts } from "../fonts";
import { decimalBytes } from "../hardware";
import { appModes, LOCK_MODES, type LockMode, withAppMode } from "../lock-notices";
import { options } from "../options";
import { type Combo, COMBO_ACTIONS, type ComboAction, opensApp } from "../side-keys";
import { type GrantableApp, grantPages } from "./grants";
import type { Choice, Control, Entry, Page, SliderControl, Value } from "./registry";
import { ROOT } from "./registry";

type Declared = typeof options;
type Key = keyof Declared & string;

export type SettingsContext = {
  /** The values in use: the config's with the ones set here over them. */
  readonly values: OptionValues<Declared>;
  readonly overridden: (key: string) => boolean;
  readonly set: (key: string, value: unknown) => void;
  readonly reset: (key: string) => void;
  /** The screen's scale; undefined until the compositor names the screen. */
  readonly scale: number | undefined;
  readonly rescale: (to: number) => void;
  readonly about: About;
  /** Whether Developer options show, after seven taps on the generation. */
  readonly developer: boolean;
  readonly tapGeneration: () => void;
  /** Opens the desktop's own Settings app; false when it is not installed. */
  readonly openDesktopSettings: () => boolean;
  /** Powers off with the battery cut until a charger is plugged in (plugd's ShipMode). */
  readonly shipMode: () => void;
  /** Drops every day of screen time the phone keeps. */
  readonly forgetScreenTime: () => void;
  /** The modem's radio modes now; undefined while no modem tells them. */
  readonly radio: { readonly modes: Modes; readonly supported: readonly Modes[] } | undefined;
  /** Lets the modem use `modes`: it registers again, so data and calls drop for a few seconds. */
  readonly setRadio: (modes: Modes) => void;
  /** Mobile data's profile and what was chosen for it; undefined until they are read. */
  readonly data: DataSettings | undefined;
  /** Sets one of the profile's values, now and after each start. */
  readonly chooseData: <Key extends keyof DataValues>(key: Key, value: DataValues[Key]) => void;
  /** Gives the profile its own value back. */
  readonly handBackData: (key: keyof DataValues) => void;
  /** The SIM's PIN; undefined without an open SIM. */
  readonly simLock: SimLock | undefined;
  /** Asks for the PIN, then makes `change`. */
  readonly changeSim: (change: SimChange) => void;
  /** Every vibration's strength in percent; undefined without plugd's haptics. */
  readonly vibration: number | undefined;
  readonly setVibration: (percent: number) => void;
  /** Whether pages and apps get the camera at all; undefined until that was answered once. */
  readonly cameraAccess: boolean | undefined;
  readonly setCameraAccess: (allowed: boolean) => void;
  /** The families fontconfig has; undefined until they are read, when the fonts are typed. */
  readonly fonts: InstalledFonts | undefined;
  /** The listed apps, by desktop file ID and name, which a key combination can open and permissions are granted to. */
  readonly apps: readonly GrantableApp[];
  /** The names apps sent notifications under. */
  readonly notifiers: readonly string[];
  /** The words the keyboard learned, most used first. */
  readonly learned: readonly LearnedWordSummary[];
  /** Forgets a learned word in every language, and the pairs it is in. */
  readonly forgetLearned: (word: string) => void;
  /** Forgets every learned word and pair. */
  readonly forgetAllLearned: () => void;
};

/** A learned word as the settings list it: how often it was used, and the languages it was learned in. */
export type LearnedWordSummary = {
  readonly word: string;
  readonly uses: number;
  readonly languages: readonly string[];
};

const LOCK_NOTIFICATIONS = "lockNotifications";

export const PAGES: readonly Page[] = [
  {
    id: ROOT,
    title: "Settings",
    sections: ["Screen and sound", "Typing and buttons", "Privacy and security", "Connections", "Phone"],
  },
  {
    id: "display",
    title: "Display",
    parent: ROOT,
    icon: mdMonitor,
    about: "Size, colours, font, wallpaper",
    section: "Screen and sound",
    sections: ["Size", "Look", "Screen", "Other apps"],
  },
  { id: "statusBar", title: "Status bar", parent: "display", about: "Height and the camera notch", section: "Size" },
  {
    id: "sound",
    title: "Sound & vibration",
    parent: ROOT,
    icon: mdVibrate,
    about: "Volume, vibration strength",
    section: "Screen and sound",
  },
  {
    id: "lock",
    title: "Lock screen",
    parent: ROOT,
    icon: mdLockOutline,
    about: "Lock delay, PIN pad, calls and notifications while locked",
    section: "Privacy and security",
  },
  {
    id: LOCK_NOTIFICATIONS,
    title: "Notifications while locked",
    parent: "lock",
    about: "How much shows on the lock screen, and per app",
  },
  {
    id: "keyboard",
    title: "Keyboard",
    parent: ROOT,
    icon: mdKeyboardOutline,
    about: "Language, suggestions, corrections, learned words",
    section: "Typing and buttons",
  },
  {
    id: "buttons",
    title: "Buttons",
    parent: ROOT,
    icon: mdGestureTapButton,
    about: "Key combinations and what they do",
    section: "Typing and buttons",
  },
  {
    id: "home",
    title: "Home screen",
    parent: ROOT,
    icon: mdHomeOutline,
    about: "Hand, hidden apps, search",
    section: "Screen and sound",
  },
  {
    id: "mobile",
    title: "Mobile network",
    parent: ROOT,
    icon: mdAntenna,
    about: "Roaming, 2G to 5G, the SIM's PIN",
    section: "Connections",
  },
  {
    id: "screenTime",
    title: "Screen time",
    parent: ROOT,
    icon: mdChartBar,
    about: "Time in each app, per day",
    section: "Phone",
  },
  {
    id: "privacy",
    title: "Permissions",
    parent: ROOT,
    icon: mdShieldLockOutline,
    about: "What sites and apps may use",
    section: "Privacy and security",
  },
  {
    id: "about",
    title: "About phone",
    parent: ROOT,
    icon: mdInformationOutline,
    about: "Software, generation, hardware",
    section: "Phone",
  },
  {
    id: "developer",
    title: "Developer options",
    parent: ROOT,
    icon: mdDeveloperBoard,
    about: "Touches, desktop settings",
    section: "Phone",
  },
];

const GREETER = "The login screen after a restart keeps the config's value.";

const waitLabel = (value: number, zero: string): string =>
  value === 0 ? zero : value < 60 ? `${value.toString()} s` : `${Math.round(value / 60).toString()} min`;

/** A slider over a wait in seconds that snaps to `stops`; 0, when a stop, reads `zero`. */
const waitControl = (stops: readonly number[], zero = "0 s"): SliderControl => {
  const min = stops[0] ?? 0;
  const max = stops.at(-1) ?? 0;
  const middle = stops[Math.floor(stops.length / 2)] ?? min;
  return {
    kind: "slider",
    min,
    max,
    step: 5,
    stops,
    marks: [min, middle, max].map((value) => ({ value, label: waitLabel(value, zero) })),
    format: (value) => waitLabel(value, zero),
  };
};

const COMBO_LABELS: Readonly<Record<ComboAction, string>> = {
  none: "Nothing",
  screenshot: "Screenshot",
  record: "Record the screen",
  mute: "Mute",
  keypad: "Keypad",
  recents: "Recent apps",
  explode: "Spread out windows",
  lock: "Lock the screen",
  flashlight: "Flashlight",
};

const COMBOS = ["volumeDownPower", "volumeUpPower", "volumeUpDown", "powerTwice"] as const satisfies readonly Combo[];

/** A combination's actions, then an entry to open each app. */
export const comboChoices = (apps: SettingsContext["apps"]): Choice[] => [
  ...COMBO_ACTIONS.map((value): Choice => ({ value, label: COMBO_LABELS[value] })),
  ...apps.map(({ id, name }): Choice => ({ value: opensApp(id), label: `Open ${name}` })),
];

const comboControl = (context: SettingsContext, key: Key): Control | undefined =>
  COMBOS.some((combo) => combo === key) ? { kind: "choice", choices: comboChoices(context.apps) } : undefined;

/** How each shell option shows: its page, title and short line, and a control other than its kind's. */
type Meta = {
  readonly page: string;
  readonly title: string;
  readonly about: string;
  readonly words?: string;
  readonly control?: Control;
  readonly labels?: Readonly<Record<string, string>>;
  readonly note?: string;
  readonly readBy?: string;
  readonly section?: string;
  /** Whether the entry shows; always when absent. */
  readonly shown?: (values: SettingsContext["values"]) => boolean;
};

const LOCK_MODE_NAMES: Readonly<Record<LockMode, string>> = {
  none: "Nothing",
  app: "App",
  title: "App and title",
  text: "App, title, and text on a tap",
};

const LOCK_MODE_CHOICES: readonly Choice[] = [
  { value: "none", label: LOCK_MODE_NAMES.none, about: "The lock screen says nothing of it" },
  { value: "app", label: LOCK_MODE_NAMES.app, about: "Which app, and how many" },
  { value: "title", label: LOCK_MODE_NAMES.title, about: "Often who wrote, or the subject" },
  { value: "text", label: LOCK_MODE_NAMES.text, about: "Whoever holds the phone can read it" },
];

/** A slider for one kind's vibration, shown once a feedbackd theme is named for it to scale. */
const kindStrength = (title: string, words: string): Meta => ({
  page: "sound",
  section: "Vibration",
  title,
  about: "In percent of feedbackd's own",
  words: `haptics buzz vibrate ${words}`,
  control: {
    kind: "slider",
    min: 0,
    max: 200,
    step: 10,
    marks: [
      { value: 0, label: "Off" },
      { value: 100, label: "Default" },
      { value: 200, label: "Double" },
    ],
    format: (value) => (value === 0 ? "Off" : `${value.toString()} %`),
  },
  shown: (values) => values.feedbackTheme !== "",
});

const px = (min: number, max: number): Control => ({ kind: "stepper", min, max, step: 1, unit: "px" });

const META: Record<Key, Meta> = {
  theme: {
    page: "developer",
    title: "Theme overrides",
    about: "Set in the config file",
    shown: () => false,
  },
  textScale: {
    page: "display",
    section: "Size",
    title: "Text size",
    about: "Of the shell and apps; keys and the status bar keep theirs",
    words: "font bigger larger smaller accessibility a11y",
    control: {
      kind: "slider",
      min: TEXT_SCALE.min,
      max: TEXT_SCALE.max,
      step: 0.05,
      marks: [
        { value: TEXT_SCALE.default, label: "Default" },
        { value: TEXT_SCALE.max, label: "Largest" },
      ],
      format: (value) => `${Math.round(value * 100).toString()} %`,
    },
  },
  scheme: {
    page: "display",
    section: "Look",
    title: "Colour scheme",
    about: "The colours of the shell and the desktop",
    words: "theme dark light palette",
    control: {
      kind: "choice",
      choices: SCHEMES.map((scheme) => ({ value: scheme.slug, label: scheme.name, about: scheme.variant })),
    },
  },
  font: {
    page: "display",
    section: "Look",
    title: "Font",
    about: "The family of the shell's text, as CSS names it",
    words: "typeface",
  },
  monoFont: {
    page: "display",
    section: "Look",
    title: "Monospace font",
    about: "The family of terminals, code and logs, as CSS names it",
    words: "typeface fixed width code terminal",
  },
  appStyle: {
    page: "display",
    section: "Other apps",
    title: "Light or dark",
    about: "Of apps outside the shell; Auto follows the colour scheme",
    words: "theme dark light mode color-scheme auto",
    labels: { scheme: "Auto", light: "Light", dark: "Dark" },
    readBy: "Electron, GTK 4 and libadwaita, Qt 6.5 and later, web pages",
  },
  appAccent: {
    page: "display",
    section: "Other apps",
    title: "Accent colour",
    about: "Of the shell and other apps",
    words: "highlight color",
    labels: { scheme: "The colour scheme's", config: "The config's own" },
    readBy: "libadwaita 1.6 and later (GNOME 47), KDE",
  },
  appHighContrast: {
    page: "display",
    section: "Other apps",
    title: "High contrast",
    about: "Asks apps to set text and edges apart more",
    words: "accessibility a11y",
    readBy: "GTK 4, Qt, Electron",
  },
  appReducedMotion: {
    page: "display",
    section: "Other apps",
    title: "Reduce motion",
    about: "Asks apps to keep animation to a minimum",
    words: "accessibility a11y animations",
    readBy: "GTK, as enable-animations",
  },
  appFonts: {
    page: "display",
    section: "Other apps",
    title: "The shell's fonts",
    about: "Apps get the Font and Monospace font above",
    words: "typeface",
    readBy: "GTK apps; Qt partly",
  },
  wallpaper: {
    page: "display",
    section: "Look",
    title: "Wallpaper",
    about: "A picture for the home screen, by its path",
    words: "background picture image",
    control: { kind: "file", filter: { name: "Images", extensions: PICTURE_EXTENSIONS } },
  },
  statusHeight: { page: "statusBar", title: "Height", about: "At least the camera notch's", control: px(16, 120) },
  cornerInset: { page: "statusBar", title: "Side margin", about: "Clear of the rounded corners", control: px(0, 80) },
  notchWidth: {
    page: "statusBar",
    title: "Notch width",
    about: "Items keep clear of it",
    words: "camera cutout",
    control: px(0, 200),
  },
  insetsAtScale: {
    page: "statusBar",
    title: "Measured at scale",
    about: "The lengths above keep their size at any display size",
    control: {
      kind: "slider",
      min: 0,
      max: 8,
      step: 0.05,
      precise: true,
      format: (value) => (value === 0 ? "Off" : `${value.toString()}×`),
    },
  },
  pinPad: {
    page: "lock",
    title: "PIN pad",
    about: "A number pad on the lock screen",
    words: "code unlock",
    note: GREETER,
  },
  pinLength: {
    page: "lock",
    title: "PIN length",
    about: "Unlock as soon as this many digits are typed; 0 waits for the unlock key",
    words: "code digits",
    control: { kind: "stepper", min: 0, max: 64, step: 1 },
    note: GREETER,
  },
  lockDelaySeconds: {
    page: "lock",
    title: "Lock after screen off",
    about: "A power key press within this time brings back the open session",
    words: "timeout delay sleep auto lock",
    control: waitControl([0, 5, 15, 30, 60, 120, 300], "At once"),
  },
  dimAfterSeconds: {
    page: "display",
    section: "Screen",
    title: "Dim after",
    about: "The screen dims when nobody touched it for this long; a touch brings it back",
    words: "idle fade darken timeout",
    control: waitControl([0, 10, 15, 20, 30, 45, 60, 120, 300], "Never"),
  },
  screenOffAfterSeconds: {
    page: "display",
    section: "Screen",
    title: "Screen off after",
    about: "The screen turns off when nobody touched it for this long",
    words: "idle sleep blank timeout",
    control: waitControl([15, 30, 45, 60, 120, 300, 590]),
  },
  lockedScreenOffAfterSeconds: {
    page: "lock",
    title: "Lock screen off after",
    about: "The lock screen turns off when nobody touched it for this long",
    words: "idle sleep blank timeout",
    control: waitControl([5, 10, 15, 30, 60]),
  },
  answerLocked: {
    page: "lock",
    title: "Answer calls while locked",
    about: "Answer, decline and hang up without unlocking",
    words: "phone call",
  },
  lockNotifications: {
    page: LOCK_NOTIFICATIONS,
    title: "Show",
    about: "Of a notification that comes while the phone is locked",
    words: "lock screen privacy preview content hide sensitive",
    control: { kind: "choice", choices: LOCK_MODE_CHOICES },
  },
  lockNotificationApps: {
    page: LOCK_NOTIFICATIONS,
    title: "Apps with their own setting",
    about: "A line each: none, app, title or text, then the app's name",
    shown: () => false,
  },
  keyboardLanguage: {
    page: "keyboard",
    section: "Keys",
    title: "Language",
    about: "The on-screen keyboard's letters",
    words: "layout swedish english",
    labels: { english: "English", swedish: "Svenska" },
    note: GREETER,
  },
  keyboardLongPressMs: {
    page: "keyboard",
    section: "Keys",
    title: "Long press delay",
    about: "How long a key is held before it offers its digit, symbol or é, ö and the like",
    words: "hold accent digit symbol",
    control: {
      kind: "slider",
      min: 100,
      max: 2000,
      step: 50,
      unit: "ms",
      precise: true,
      marks: [
        { value: 300, label: "Default" },
        { value: 1000, label: "Slow" },
        { value: 2000, label: "Slowest" },
      ],
    },
  },
  keyboardDeleteWords: {
    page: "keyboard",
    section: "Keys",
    title: "Held backspace deletes words",
    about: "After 0.7 s held, a word at a time",
    words: "backspace delete erase",
  },
  keyboardMarkAfterPick: {
    page: "keyboard",
    section: "Keys",
    title: "Marks after a picked word",
    about: "A . or , typed right after a pick takes the place of its space",
    words: "punctuation space period comma",
  },
  keyboardSuggestions: {
    page: "keyboard",
    section: "Suggestions",
    title: "Words in the strip",
    about: "How many words it offers at once",
    words: "suggestions prediction strip count",
    control: { kind: "stepper", min: 1, max: 5, step: 1 },
  },
  keyboardNextWords: {
    page: "keyboard",
    section: "Suggestions",
    title: "Next words",
    about: "Before a word is begun, offer the words likely to come next",
    words: "suggestions prediction next word",
  },
  keyboardCorrect: {
    page: "keyboard",
    section: "Suggestions",
    title: "Typo corrections",
    about: "Offer the word a typo was meant to be; nothing typed is replaced",
    words: "autocorrect spelling typo correction",
  },
  keyboardCorrection: {
    page: "keyboard",
    section: "Suggestions",
    title: "Corrections",
    about: "How readily a correction comes before words that start as typed",
    words: "autocorrect spelling typo correction strength",
    labels: { cautious: "Cautious", balanced: "Balanced", eager: "Eager" },
    shown: (values) => values.keyboardCorrect,
  },
  keyboardCorrectFrom: {
    page: "keyboard",
    section: "Suggestions",
    title: "Correct from",
    about: "The fewest letters typed before corrections are offered",
    words: "autocorrect spelling typo correction letters",
    control: { kind: "stepper", min: 2, max: 8, step: 1, unit: "letters" },
    shown: (values) => values.keyboardCorrect,
  },
  learnWords: {
    page: "keyboard",
    section: "Learning",
    title: "Learn typed words",
    about: "Each word in its language, and which word follows which; kept on this phone only, and off forgets them",
    words: "suggestions prediction personal dictionary privacy",
  },
  wordLists: {
    page: "keyboard",
    section: "Word lists",
    title: "Word lists",
    about: "Word frequency lists the suggestions come from, a path a line",
    words: "suggestions prediction completion dictionary",
  },
  wordListLanguages: {
    page: "keyboard",
    section: "Word lists",
    title: "Word list languages",
    about: "Each word list's language, a tag a line in the same order, such as sv",
    words: "suggestions language forget",
  },
  nextWordTables: {
    page: "keyboard",
    section: "Word lists",
    title: "Next-word tables",
    about: "Tables of the words that most often follow each word, a path a line",
    words: "suggestions prediction next word",
  },
  navOrder: {
    page: "buttons",
    title: "Navigation buttons",
    about: "Which side Back and Recents sit on",
    words: "back recents order swap nav bar navigation",
    labels: { "back-home-recents": "◁ ○ ▢", "recents-home-back": "▢ ○ ◁" },
  },
  volumeDownPower: {
    page: "buttons",
    title: "Volume down + Power",
    about: "Held together",
    words: "chord combination shortcut keys",
  },
  volumeUpPower: {
    page: "buttons",
    title: "Volume up + Power",
    about: "Held together",
    words: "chord combination shortcut keys",
  },
  volumeUpDown: {
    page: "buttons",
    title: "Volume up + Volume down",
    about: "Held together",
    words: "chord combination shortcut keys",
  },
  powerTwice: {
    page: "buttons",
    title: "Power twice",
    about: "Pressed twice quickly",
    words: "double press camera gesture combination shortcut keys",
  },
  hand: {
    page: "home",
    title: "Hand",
    about: "Which thumb one-sided buttons sit under",
    words: "left handed right handed",
    labels: { right: "Right", left: "Left" },
    note: GREETER,
  },
  omitApps: {
    page: "home",
    title: "Hidden apps",
    about: "Desktop file IDs the app list leaves out, a glob a line",
    words: "omit launcher drawer",
  },
  search: { page: "home", title: "Search engine", about: "With %s where the words go", words: "browser web" },
  allow: {
    page: "privacy",
    section: "As text",
    title: "Granted permissions",
    about: "A line each: an origin, then its permissions",
    words: "camera microphone location allow",
  },
  showTouches: {
    page: "developer",
    title: "Show touches",
    about: "A circle under each finger",
    words: "pointer finger",
  },
  feedbackTheme: {
    page: "developer",
    title: "feedbackd theme",
    about: "The theme the vibration of each kind scales, by its path",
    words: "haptics vibration feedbackd",
  },
  vibrateKeys: kindStrength("Key taps", "keyboard buttons typing"),
  vibrateCalls: kindStrength("Calls", "ring incoming phone"),
  vibrateNotifications: kindStrength("Notifications", "messages sms"),
  vibrateAlarms: kindStrength("Alarms", "clock timer"),
};

const capitalised = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** The control an option's kind takes, where its meta names none. */
const controlOf = (option: Option, meta: Meta): Control => {
  if (meta.control !== undefined) {
    return meta.control;
  }
  switch (option.kind) {
    case "toggle":
      return { kind: "toggle" };
    case "choice":
      return {
        kind: "choice",
        choices: option.choices.map((value): Choice => ({ value, label: meta.labels?.[value] ?? capitalised(value) })),
      };
    case "number":
      return { kind: "stepper", min: option.min ?? 0, max: option.max ?? 1_000_000, step: 1 };
    case "list":
      return { kind: "lines" };
    default:
      return { kind: "text" };
  }
};

const FONT_DEFAULTS = {
  font: { value: PHONE_FAMILY, label: "System font", about: "The default" },
  monoFont: { value: "", label: "Hack Nerd Font Mono", about: "The default" },
} as const satisfies Partial<Record<Key, Choice>>;

/** A font setting's list of installed families; undefined for any other setting, or until the families are read. */
const fontControl = (context: SettingsContext, key: Key): Control | undefined => {
  if (context.fonts === undefined || (key !== "font" && key !== "monoFont")) {
    return undefined;
  }
  const installed = key === "font" ? context.fonts.text : context.fonts.mono;
  return { kind: "choice", choices: fontChoices(FONT_DEFAULTS[key], installed, context.values[key]) };
};

const optionEntry = (context: SettingsContext, key: Key): Entry => {
  const option: Option = options[key];
  const meta = META[key];
  return {
    key,
    page: meta.page,
    section: meta.section,
    title: meta.title,
    about: meta.about,
    words: meta.words,
    note: meta.note,
    readBy: meta.readBy,
    control: fontControl(context, key) ?? comboControl(context, key) ?? controlOf(option, meta),
    value: () => context.values[key] as Value,
    set: (value) => {
      if (optionProblem(option, value) === undefined) {
        context.set(key, value);
      }
    },
    overridden: () => context.overridden(key),
    reset: () => context.reset(key),
  };
};

const vibration = (context: SettingsContext): Entry[] =>
  context.vibration === undefined
    ? []
    : [
        {
          key: "vibration",
          page: "sound",
          section: "Vibration",
          title: "Vibration strength",
          about: "Key taps, rings and notifications alike",
          words: "haptics buzz vibrate motor",
          control: {
            kind: "slider",
            min: 0,
            max: 100,
            step: 5,
            marks: [
              { value: 0, label: "Off" },
              { value: 50, label: "Medium" },
              { value: 100, label: "Full" },
            ],
            format: (value) => (value === 0 ? "Off" : `${value.toString()} %`),
          },
          value: () => context.vibration,
          set: (value) => {
            if (typeof value === "number") {
              context.setVibration(value);
            }
          },
        },
      ];

/** One row per part of the hardware that could be read, under its own header. */
const hardwareEntries = (about: About): Entry[] =>
  (
    [
      ["model", "Model", "phone device name", about.model],
      ["chip", "Chip", "soc processor cpu snapdragon", about.chip],
      ["cores", "Processor cores", "cpu", about.cores?.toString()],
      ["memory", "Memory", "ram", about.memoryBytes === undefined ? undefined : decimalBytes(about.memoryBytes)],
      [
        "storage",
        "Storage",
        "disk ufs flash",
        about.storageBytes === undefined ? undefined : decimalBytes(about.storageBytes),
      ],
      ["screen", "Screen", "display resolution", about.screen],
      [
        "battery",
        "Battery",
        "capacity mah",
        about.batteryMah === undefined ? undefined : `${about.batteryMah.toString()} mAh`,
      ],
      ["cameras", "Cameras", "camera sensor", about.cameras],
    ] as const
  ).flatMap(([key, title, words, value]) =>
    value === undefined
      ? []
      : [
          {
            key: `about.${key}`,
            page: "about",
            section: "Hardware",
            title,
            words,
            control: { kind: "info" },
            value: () => value,
          },
        ],
  );

const RADIO_NOTE = "The modem registers again, so data and calls drop for a few seconds";

/** One switch per mode the modem has and the mode it prefers, while a modem tells them. */
const radio = (context: SettingsContext): Entry[] => {
  const { radio: now } = context;
  if (now === undefined) return [];
  const switches = switchable(now.supported).map((mode): Entry => ({
    key: `radio.${MODE_NAMES[mode] ?? mode}`,
    page: "mobile",
    section: "Allowed",
    title: MODE_NAMES[mode] ?? String(mode),
    about: "At least one stays on",
    words: "cellular radio generation lte nr gsm umts",
    control: { kind: "toggle" },
    value: () => (now.modes.allowed & mode) !== 0,
    set: (on) => {
      const next = toggled(now.modes, now.supported, mode, on === true);
      if (next !== undefined) context.setRadio(next);
    },
    note: RADIO_NOTE,
  }));
  const preferred: Entry = {
    key: "radio.preferred",
    page: "mobile",
    title: "Preferred",
    about: "The mode the modem tries first among those allowed",
    words: "cellular radio prefer",
    control: {
      kind: "choice",
      choices: preferredChoices(now.modes, now.supported).map((mode) => ({
        value: String(mode),
        label: MODE_NAMES[mode] ?? String(mode),
      })),
    },
    value: () => String(now.modes.preferred),
    set: (value) => {
      const next = withPreferred(now.modes, now.supported, Number(value));
      if (next !== undefined) context.setRadio(next);
    },
    note: RADIO_NOTE,
  };
  return [preferred, ...switches];
};

const data = ({ data: now, chooseData, handBackData }: SettingsContext): Entry[] => {
  if (now?.profile === undefined) return [];
  const { profile, choices, refused } = now;
  const of = (key: keyof DataValues) => ({
    key: `data.${key}`,
    page: "mobile",
    section: "Mobile data",
    overridden: () => differs(choices[profile.uuid]?.[key]),
    reset: () => handBackData(key),
    ...(refused === undefined ? {} : { note: `NetworkManager refused it: ${refused.message}` }),
  });
  return [
    {
      ...of("roaming"),
      title: "Data roaming",
      about: "Use mobile data in other operators' networks, which can cost more",
      words: "abroad travel foreign",
      control: { kind: "toggle" },
      value: () => profile.values.roaming,
      set: (on) => chooseData("roaming", on === true),
    },
    {
      ...of("apn"),
      title: "Access point name (APN)",
      about: "Empty for the one that is known for the SIM. Data reconnects.",
      words: "internet operator carrier",
      control: { kind: "text", placeholder: "Automatic", refused: apnRefused },
      value: () => profile.values.apn,
      set: (apn) => chooseData("apn", String(apn).trim()),
    },
  ];
};

const sim = ({ simLock, changeSim }: SettingsContext): Entry[] => {
  if (simLock === undefined) return [];
  const at = { page: "mobile", section: "SIM card", words: "sim pin code lock security" };
  const lock: Entry = {
    ...at,
    key: "sim.lock",
    title: "SIM PIN",
    about: "Ask for the SIM's PIN when the phone starts",
    control: { kind: "toggle" },
    value: () => simLock.on,
    set: (on) => changeSim(on === true ? SimChange.TurnOn : SimChange.TurnOff),
  };
  const another: Entry = {
    ...at,
    key: "sim.pin",
    title: "Change SIM PIN",
    about: "Takes the PIN in use, then a new one",
    control: { kind: "action", run: () => changeSim(SimChange.Another) },
    value: () => undefined,
  };
  // A SIM takes another PIN only while it asks for one (3GPP TS 31.101, CHANGE PIN).
  return simLock.on ? [lock, another] : [lock];
};

const cameraAccess = (context: SettingsContext): Entry[] =>
  context.cameraAccess === undefined
    ? []
    : [
        {
          key: "cameraAccess",
          page: "privacy",
          title: "Camera access",
          about: "When off, no site and no app finds a camera",
          words: "portal permission video photo block deny",
          control: { kind: "toggle" },
          value: () => context.cameraAccess,
          set: (value) => context.setCameraAccess(value === true),
        },
      ];

const ownEntries = (context: SettingsContext): Entry[] => [
  ...vibration(context),
  ...cameraAccess(context),
  ...data(context),
  ...radio(context),
  ...sim(context),
  {
    key: "displaySize",
    page: "display",
    section: "Size",
    title: "Display size",
    about: "Makes everything on the screen larger or smaller",
    words: "scale zoom text bigger smaller",
    control: {
      kind: "slider",
      min: SMALLEST,
      max: LARGEST,
      step: STEP,
      marks: [
        { value: SMALLEST, label: "Small" },
        { value: 2.5, label: "Default" },
        { value: LARGEST, label: "Large" },
      ],
      format: (value) => `${value.toString()}×`,
    },
    value: () => context.scale,
    set: (value) => {
      if (typeof value === "number") {
        context.rescale(value);
      }
    },
  },
  {
    key: "about.os",
    page: "about",
    title: "Software",
    words: "version nixos",
    control: { kind: "info" },
    value: () => context.about.os ?? "Unknown",
  },
  {
    key: "about.generation",
    page: "about",
    title: "Generation",
    words: "build number",
    control: { kind: "action", run: () => context.tapGeneration() },
    value: () => context.about.generation?.toString() ?? "Unknown",
  },
  {
    key: "about.kernel",
    page: "about",
    title: "Kernel",
    words: "linux version",
    control: { kind: "info" },
    value: () => (context.about.kernel === undefined ? "Unknown" : `Linux ${context.about.kernel}`),
  },
  ...hardwareEntries(context.about),
  {
    key: "about.shipMode",
    page: "about",
    title: "Store the phone",
    about: "Powers off and cuts the battery until a charger is plugged in, so it keeps its charge for weeks",
    words: "ship mode storage battery power off",
    control: {
      kind: "action",
      run: () => context.shipMode(),
      confirm: "Tap again to power off until a charger is plugged in",
    },
    value: () => undefined,
  },
  {
    key: "screenTime.forget",
    page: "screenTime",
    title: "Forget screen time",
    about: "The phone keeps each app's time for 30 days, on the phone only",
    words: "wellbeing usage clear delete",
    control: { kind: "action", run: () => context.forgetScreenTime(), confirm: "Tap again to forget every day" },
    value: () => undefined,
  },
  {
    key: "desktopSettings",
    page: "developer",
    title: "Desktop settings",
    about: "The desktop's own Settings app, which reads its config, not this phone's",
    words: "domicile engine",
    control: { kind: "action", run: () => void context.openDesktopSettings() },
    value: () => undefined,
  },
];

const LEARNED_PAGE = "keyboardLearned";
/** The most used words the list shows; search finds no others, the strip still offers them. */
const LEARNED_SHOWN = 300;

/**
 * The learned words page under Keyboard, its link in Learning, and a way to
 * forget them all; nothing while the keyboard learns nothing.
 */
const AS_THE_REST = "";

/** How much each app that sent a notification shows on the lock screen, where it differs from the rest. */
const lockNotificationEntries = (context: SettingsContext): Entry[] => {
  const { lockNotifications, lockNotificationApps: lines } = context.values;
  const modes = appModes(lines);
  const rest: Choice = { value: AS_THE_REST, label: `As the rest: ${LOCK_MODE_NAMES[lockNotifications]}` };
  return [...new Set([...modes.keys(), ...context.notifiers])]
    .toSorted((a, b) => a.localeCompare(b))
    .map((app): Entry => ({
      key: `lockNotifications:${app}`,
      page: LOCK_NOTIFICATIONS,
      section: "Apps",
      title: app,
      words: "lock screen notification privacy",
      control: { kind: "choice", choices: [rest, ...LOCK_MODE_CHOICES] },
      value: () => modes.get(app) ?? AS_THE_REST,
      set: (value) =>
        context.set(
          "lockNotificationApps",
          withAppMode(
            lines,
            app,
            LOCK_MODES.find((mode) => mode === value),
          ),
        ),
    }));
};

const learnedPage = (context: SettingsContext): { pages: Page[]; entries: Entry[] } => {
  if (!context.values.learnWords) return { pages: [], entries: [] };
  const { learned } = context;
  const count = learned.length;
  const words = learned.slice(0, LEARNED_SHOWN).map(({ word, uses, languages }): Entry => ({
    key: `learned:${word}`,
    page: LEARNED_PAGE,
    title: word,
    about: [`${uses.toString()} ${uses === 1 ? "use" : "uses"}`, ...languages].join(" · "),
    words: "learned word forget",
    control: { kind: "action", run: () => context.forgetLearned(word), confirm: "Tap again to forget it" },
    value: () => undefined,
  }));
  const more: Entry[] =
    count > LEARNED_SHOWN
      ? [
          {
            key: "learned.more",
            page: LEARNED_PAGE,
            title: `${(count - LEARNED_SHOWN).toString()} more`,
            about: "Used less; the strip still offers them",
            control: { kind: "info" },
            value: () => undefined,
          },
        ]
      : [];
  const forgetAll: Entry[] =
    count === 0
      ? []
      : [
          {
            key: "learned.forgetAll",
            page: "keyboard",
            section: "Learning",
            title: "Forget learned words",
            about: "Every word and pair learned on this phone",
            words: "clear delete reset learned dictionary privacy",
            control: {
              kind: "action",
              run: () => context.forgetAllLearned(),
              confirm: "Tap again to forget every learned word",
            },
            value: () => undefined,
          },
        ];
  return {
    pages: [
      { id: LEARNED_PAGE, title: "Learned words", parent: "keyboard", about: "Most used first; tap one to forget it" },
    ],
    entries: [
      {
        key: `page:${LEARNED_PAGE}`,
        page: "keyboard",
        section: "Learning",
        title: "Learned words",
        about: count === 0 ? "None yet" : `${count.toString()} ${count === 1 ? "word" : "words"}; tap one to forget it`,
        words: "learned dictionary personal",
        control: { kind: "page", page: LEARNED_PAGE },
        value: () => undefined,
      },
      ...forgetAll,
      ...words,
      ...more,
    ],
  };
};

/** Links from each page to the pages under it that hold entries. */
const pageLinks = (entries: readonly Entry[], pages: readonly Page[]): Entry[] => {
  const holding = new Set(entries.map((entry) => entry.page));
  // A page holds entries when one of its own pages does.
  for (const page of pages.toReversed()) {
    if (holding.has(page.id) && page.parent !== undefined) {
      holding.add(page.parent);
    }
  }
  return pages.flatMap((page) =>
    page.parent !== undefined && holding.has(page.id)
      ? [
          {
            key: `page:${page.id}`,
            page: page.parent,
            title: page.title,
            about: page.about,
            section: page.section,
            control: { kind: "page", page: page.id } as const,
            value: () => undefined,
          },
        ]
      : [],
  );
};

/** Every entry, links to pages included; Developer options only once shown. */
export const phoneSettings = (context: SettingsContext): { pages: readonly Page[]; entries: readonly Entry[] } => {
  const grants = grantPages(context.apps, context.values.allow, (lines) => context.set("allow", lines));
  const learned = learnedPage(context);
  const settings = [
    ...ownEntries(context),
    ...grants.entries,
    ...(Object.keys(META) as Key[])
      .filter((key) => META[key].shown?.(context.values) ?? true)
      .map((key) => optionEntry(context, key)),
    ...lockNotificationEntries(context),
    // After the options, so the keyboard page's Learning section follows Suggestions.
    ...learned.entries,
  ].filter((entry) => context.developer || entry.page !== "developer");
  return {
    pages: [...PAGES, ...grants.pages, ...learned.pages],
    entries: [...settings, ...pageLinks(settings, PAGES)],
  };
};

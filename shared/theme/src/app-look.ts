/**
 * What other apps read of the desktop's look: the settings portal's light or
 * dark, accent, contrast, motion and fonts, which come from the config's
 * `theme` section. A shell sets them as temporary changes of that section.
 */
import { type Fonts, TEXT_SCALE } from "./css";
import { COLORS, type Theme, type Variant } from "./tinted8";

/** Light or dark for apps: the colour scheme's own, or one of the two. */
export const APP_STYLES = ["scheme", "light", "dark"] as const;
export type AppStyle = (typeof APP_STYLES)[number];

/** The accent apps get: the scheme's, the config's own, or one of the palette's colours. */
export const APP_ACCENTS = ["scheme", "config", ...COLORS] as const;
export type AppAccent = (typeof APP_ACCENTS)[number];

export type AppLook = {
  readonly style: AppStyle;
  readonly accent: AppAccent;
  readonly highContrast: boolean;
  readonly reducedMotion: boolean;
  /** Whether apps get the shell's fonts. */
  readonly fonts: boolean;
};

/** A setting under the config's `theme`, and its value; `undefined` hands it back to the config file. */
export type ThemeChange = { readonly key: string; readonly value: string | number | boolean | undefined };

/** The light or dark apps and pages wear. */
export const appVariant = (style: AppStyle, theme: Theme): Variant => (style === "scheme" ? theme.variant : style);

/** Families no font name can stand for: the toolkit's own default does. */
const GENERIC = new Set(["system-ui", "sans-serif", "serif", "monospace", "cursive", "fantasy", "math", "emoji"]);

/**
 * The Pango description GTK reads for a CSS font-family list: its first
 * family, at GTK's own default size. `undefined` for a generic family.
 */
export const pangoFontOf = (family: string): string | undefined => {
  const first = (family.split(",")[0] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");
  return first === "" || GENERIC.has(first) || first.startsWith("ui-") ? undefined : `${first} 10`;
};

/** The `theme` settings that make other apps follow `look`, worn over `theme` in `fonts`. */
export const appThemeChanges = (look: AppLook, theme: Theme, fonts: Fonts): ThemeChange[] => [
  {
    key: "accent_color",
    value:
      look.accent === "config"
        ? undefined
        : look.accent === "scheme"
          ? theme.ui["ui.accent.normal"]
          : theme.palette[look.accent].normal,
  },
  { key: "contrast", value: look.highContrast ? "high" : undefined },
  { key: "reduced_motion", value: look.reducedMotion ? true : undefined },
  ...fontChanges(fonts, look.fonts),
  textSizeChange(fonts),
];

/** The `theme` setting that gives other apps the shell's text size, or hands it back to the config file at the default. */
export const textSizeChange = ({ scale = TEXT_SCALE.default }: Fonts): ThemeChange => ({
  key: "text_scale_percent",
  value: scale === TEXT_SCALE.default ? undefined : Math.round(scale * 100),
});

/** The `theme` settings that give other apps `fonts`, or hand theirs back to the config file. */
export const fontChanges = (fonts: Fonts, given: boolean): ThemeChange[] => [
  { key: "font_name", value: given ? pangoFontOf(fonts.text) : undefined },
  { key: "monospace_font_name", value: given ? pangoFontOf(fonts.mono) : undefined },
];

/** A temporary change of the config in force, as the SDK's `config.overrides()` gives it. */
export type InForce = { readonly path: readonly (string | number)[]; readonly value: unknown };

/** What to lay over the config and what to hand back to it, for `changes` over the changes `inForce`. */
export const themeEdits = (
  changes: readonly ThemeChange[],
  inForce: readonly InForce[],
): { set: { path: string[]; value: string | number | boolean }[]; reset: string[][] } => {
  const set: { path: string[]; value: string | number | boolean }[] = [];
  const reset: string[][] = [];
  for (const { key, value } of changes) {
    const path = ["theme", key];
    const current = inForce.find(
      (change) => change.path.length === 2 && change.path[0] === "theme" && change.path[1] === key,
    );
    if (value === undefined) {
      if (current !== undefined) reset.push(path);
    } else if (current?.value !== value) {
      set.push({ path, value });
    }
  }
  return { set, reset };
};

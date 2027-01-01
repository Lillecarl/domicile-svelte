import { COLORS, mutedOf, ROLES, type Theme, textOn } from "./tinted8";

const STATUSES = ["error", "info", "success", "warning"] as const;

/**
 * A theme as CSS custom properties:
 *
 * - `--palette-red`, `--palette-red-dim`, `--palette-red-bright`, and
 *   `--palette-red-on`, the text that reads on it;
 * - every UI role, `ui.global.normal.background` as
 *   `--ui-global-normal-background`;
 * - `--ui-muted-foreground`, text that matters less, such as a description;
 *   `--palette-gray` is for what is not text, or is disabled;
 * - `--ui-accent-on`, the text that reads on the accent, and
 *   `--ui-status-error-on` and the like for each status.
 */
export const propertiesOf = (theme: Theme): Record<`--${string}`, string> => {
  const properties: Record<`--${string}`, string> = {};
  for (const color of COLORS) {
    const { dim, normal, bright } = theme.palette[color];
    properties[`--palette-${color}`] = normal;
    properties[`--palette-${color}-dim`] = dim;
    properties[`--palette-${color}-bright`] = bright;
    properties[`--palette-${color}-on`] = textOn(theme, normal);
  }
  for (const role of ROLES) properties[`--${role.replaceAll(".", "-")}`] = theme.ui[role];
  properties["--ui-muted-foreground"] = mutedOf(theme);
  properties["--ui-accent-on"] = textOn(theme, theme.ui["ui.accent.normal"]);
  for (const status of STATUSES)
    properties[`--ui-status-${status}-on`] = textOn(theme, theme.ui[`ui.status.${status}`]);
  return properties;
};

/**
 * The desk's own font, after any family the user names: its glyphs draw the bar's icons.
 * Propo, because plain Hack Nerd Font draws an icon wider than its advance, so
 * it spills right of the box around it.
 */
export const DESK_FONT = '"Hack Nerd Font Propo", monospace';

/** The phone's face: a touch screen reads a proportional one better than the desk's monospace. */
export const PHONE_FAMILY = "system-ui, sans-serif";

/** The desk's monospace face, for terminals, code and logs: fixed advances, and the icons. */
export const MONO_FONT = '"Hack Nerd Font Mono", monospace';

/** A font for `family`, a CSS font-family list, with `fallback` after it; empty for `fallback` alone. */
export const fontOf = (family: string, fallback = DESK_FONT): string =>
  family.trim() === "" ? fallback : `${family}, ${fallback}`;

/** The font of each role: `--ui-font` for text, `--ui-font-mono` for monospace. */
export interface Fonts {
  text: string;
  mono: string;
  /** How much larger than its own size text is, as `--ui-text-scale`; 1 if not given. */
  scale?: number;
}

/** The text sizes the shells offer: past the largest, bars and tiles have no room for their words. */
export const TEXT_SCALE = { min: 0.85, max: 1.5, default: 1 } as const;

/** The fonts for the families a user names per role; an empty one is the desk's own. */
export const fontsOf = (families: Fonts): Fonts => ({
  text: fontOf(families.text),
  mono: fontOf(families.mono, MONO_FONT),
  scale: families.scale ?? TEXT_SCALE.default,
});

/** Paint `root` and everything under it with `theme` and `fonts`. */
export const paint = (root: HTMLElement, theme: Theme, fonts: Fonts = fontsOf({ text: "", mono: "" })): void => {
  for (const [name, value] of Object.entries(propertiesOf(theme))) root.style.setProperty(name, value);
  root.style.setProperty("--ui-font", fonts.text);
  root.style.setProperty("--ui-font-mono", fonts.mono);
  root.style.setProperty("--ui-text-scale", String(fonts.scale ?? TEXT_SCALE.default));
  root.style.colorScheme = theme.variant;
};

/** The root's attribute `<Root touch />` sets: the page has a touch screen's sizes. */
export const TOUCH_ATTRIBUTE = "data-touch";

/** Whether `<Root touch />` set the page up for touch, where a keyboard is on screen only when asked for. */
export const isTouch = (): boolean => document.documentElement.hasAttribute(TOUCH_ATTRIBUTE);

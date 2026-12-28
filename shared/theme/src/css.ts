import { COLORS, ROLES, type Theme, textOn } from "./tinted8";

const STATUSES = ["error", "info", "success", "warning"] as const;

/**
 * A theme as CSS custom properties:
 *
 * - `--palette-red`, `--palette-red-dim`, `--palette-red-bright`, and
 *   `--palette-red-on`, the text that reads on it;
 * - every UI role, `ui.global.normal.background` as
 *   `--ui-global-normal-background`;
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

/** `--ui-font` for `family`, a CSS font-family list; empty for the desk's own font. */
export const fontOf = (family: string): string => (family.trim() === "" ? DESK_FONT : `${family}, ${DESK_FONT}`);

/** Paint `root` and everything under it with `theme`, and set `--ui-font` to `font`. */
export const paint = (root: HTMLElement, theme: Theme, font = DESK_FONT): void => {
  for (const [name, value] of Object.entries(propertiesOf(theme))) root.style.setProperty(name, value);
  root.style.setProperty("--ui-font", font);
  root.style.colorScheme = theme.variant;
};

/** The root's attribute `<Root touch />` sets: the page has a touch screen's sizes. */
export const TOUCH_ATTRIBUTE = "data-touch";

/** Whether `<Root touch />` set the page up for touch, where a keyboard is on screen only when asked for. */
export const isTouch = (): boolean => document.documentElement.hasAttribute(TOUCH_ATTRIBUTE);

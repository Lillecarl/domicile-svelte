import { COLORS, ROLES, type Theme, textOn } from "./tinted8";

/**
 * A theme as CSS custom properties:
 *
 * - `--palette-red`, `--palette-red-dim`, `--palette-red-bright`, and
 *   `--palette-red-on`, the text that reads on it;
 * - every UI role, `ui.global.normal.background` as
 *   `--ui-global-normal-background`;
 * - `--ui-accent-on`, the text that reads on the accent.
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
  return properties;
};

/** Paint `root` and everything under it with `theme`. */
export const paint = (root: HTMLElement, theme: Theme): void => {
  for (const [name, value] of Object.entries(propertiesOf(theme))) root.style.setProperty(name, value);
  root.style.colorScheme = theme.variant;
};

import { expect, test } from "bun:test";

import { DESK_FONT, fontOf, propertiesOf } from "./css";
import { DEFAULT_SCHEME, schemeNamed } from "./schemes";
import { textOn, themeOf } from "./tinted8";

test("no family named: the desk's own font", () => {
  expect(fontOf("")).toBe(DESK_FONT);
  expect(fontOf("  ")).toBe(DESK_FONT);
});

test("a named family comes first, and the desk's font keeps the icons", () => {
  expect(fontOf('"Inter", sans-serif')).toBe('"Inter", sans-serif, "Hack Nerd Font Propo", monospace');
});

test("each status has the text that reads on it", () => {
  const scheme = schemeNamed(DEFAULT_SCHEME);
  if (scheme === undefined) throw new Error(`no scheme ${DEFAULT_SCHEME}`);
  const theme = themeOf(scheme);
  const properties = propertiesOf(theme);
  for (const status of ["error", "info", "success", "warning"] as const) {
    expect(properties[`--ui-status-${status}-on`]).toBe(textOn(theme, theme.ui[`ui.status.${status}`]));
  }
});

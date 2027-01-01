import { expect, test } from "bun:test";

import { DESK_FONT, fontOf, fontsOf, MONO_FONT, paint, propertiesOf } from "./css";
import { DEFAULT_SCHEME, schemeNamed } from "./schemes";
import { textOn, themeOf } from "./tinted8";

test("no family named: the desk's own font", () => {
  expect(fontOf("")).toBe(DESK_FONT);
  expect(fontOf("  ")).toBe(DESK_FONT);
});

test("a named family comes first, and the desk's font keeps the icons", () => {
  expect(fontOf('"Inter", sans-serif')).toBe('"Inter", sans-serif, "Hack Nerd Font Propo", monospace');
});

test("monospace text falls back to the desk's monospace face, which keeps the icons", () => {
  expect(fontOf("", MONO_FONT)).toBe(MONO_FONT);
  expect(fontOf('"Iosevka"', MONO_FONT)).toBe('"Iosevka", "Hack Nerd Font Mono", monospace');
});

test("paint sets the text and the monospace font", () => {
  const set = new Map<string, string>();
  const root = { style: { setProperty: (name: string, value: string) => set.set(name, value) } };
  const scheme = schemeNamed(DEFAULT_SCHEME);
  if (scheme === undefined) throw new Error(`no scheme ${DEFAULT_SCHEME}`);
  paint(root as unknown as HTMLElement, themeOf(scheme), fontsOf({ text: '"Inter"', mono: "" }));
  expect(set.get("--ui-font")).toBe(fontOf('"Inter"'));
  expect(set.get("--ui-font-mono")).toBe(MONO_FONT);
  expect(set.get("--ui-text-scale")).toBe("1");
  // Painted again with larger text, and back.
  paint(root as unknown as HTMLElement, themeOf(scheme), fontsOf({ text: "", mono: "", scale: 1.3 }));
  expect(set.get("--ui-text-scale")).toBe("1.3");
  paint(root as unknown as HTMLElement, themeOf(scheme));
  expect(set.get("--ui-text-scale")).toBe("1");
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

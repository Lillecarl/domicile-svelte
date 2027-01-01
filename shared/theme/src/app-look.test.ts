import { describe, expect, test } from "bun:test";

import {
  APP_ACCENTS,
  type AppLook,
  appThemeChanges,
  appVariant,
  fontChanges,
  pangoFontOf,
  themeEdits,
} from "./app-look";
import { fontsOf, PHONE_FAMILY } from "./css";
import { DEFAULT_SCHEME, schemeNamed } from "./schemes";
import { themeOf } from "./tinted8";

const scheme = schemeNamed(DEFAULT_SCHEME);
if (scheme === undefined) throw new Error(`${DEFAULT_SCHEME} is not in schemes.json`);
const theme = themeOf(scheme);
const defaults: AppLook = { style: "scheme", accent: "scheme", highContrast: false, reducedMotion: false, fonts: true };
const changes = (look: Partial<AppLook>, fonts = fontsOf({ text: PHONE_FAMILY, mono: "" })) =>
  Object.fromEntries(appThemeChanges({ ...defaults, ...look }, theme, fonts).map(({ key, value }) => [key, value]));

describe("appVariant", () => {
  test("follows the scheme unless set", () => {
    expect(appVariant("scheme", theme)).toBe(theme.variant);
    expect(appVariant("light", theme)).toBe("light");
  });
});

describe("pangoFontOf", () => {
  test("takes the first family, unquoted, at GTK's size", () => {
    expect(pangoFontOf('"DejaVu Sans Mono", "Hack Nerd Font Mono", monospace')).toBe("DejaVu Sans Mono 10");
  });

  test("leaves a generic family to the toolkit", () => {
    expect(pangoFontOf("system-ui, sans-serif")).toBeUndefined();
    expect(pangoFontOf("ui-monospace")).toBeUndefined();
  });
});

describe("appThemeChanges", () => {
  test("by default apps get the scheme's accent and the shell's fonts, and the config's contrast and motion", () => {
    expect(changes({})).toEqual({
      accent_color: theme.ui["ui.accent.normal"],
      contrast: undefined,
      reduced_motion: undefined,
      font_name: undefined,
      monospace_font_name: "Hack Nerd Font Mono 10",
    });
  });

  test("an accent from the palette, the config's own, high contrast, less motion, no fonts", () => {
    expect(changes({ accent: "red", highContrast: true, reducedMotion: true, fonts: false })).toEqual({
      accent_color: theme.palette.red.normal,
      contrast: "high",
      reduced_motion: true,
      font_name: undefined,
      monospace_font_name: undefined,
    });
    expect(changes({ accent: "config" })["accent_color"]).toBeUndefined();
  });
});

describe("fontChanges", () => {
  test("names the fonts and nothing else", () => {
    expect(fontChanges({ text: "Inter", mono: '"Hack Nerd Font Mono", monospace' }, true)).toEqual([
      { key: "font_name", value: "Inter 10" },
      { key: "monospace_font_name", value: "Hack Nerd Font Mono 10" },
    ]);
  });

  test("a text font nobody named leaves the apps theirs", () => {
    expect(fontChanges({ text: "", mono: "" }, true)[0]).toEqual({ key: "font_name", value: undefined });
  });

  test("hands both back", () => {
    expect(fontChanges({ text: "Inter", mono: "Iosevka" }, false).map(({ value }) => value)).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe("themeEdits", () => {
  const change = (key: string, value: unknown) => ({ path: ["theme", key], value, written: null });

  test("sets what differs, keeps what is in force, hands back what the shell no longer sets", () => {
    const edits = themeEdits(
      [
        { key: "accent_color", value: "#ff0000" },
        { key: "contrast", value: "high" },
        { key: "reduced_motion", value: undefined },
        { key: "font_name", value: undefined },
      ],
      [change("contrast", "high"), change("reduced_motion", true), change("accent_color", "#00ff00")],
    );
    expect(edits).toEqual({
      set: [{ path: ["theme", "accent_color"], value: "#ff0000" }],
      reset: [["theme", "reduced_motion"]],
    });
  });

  test("leaves changes outside the theme alone", () => {
    expect(
      themeEdits([{ key: "contrast", value: undefined }], [{ path: ["shell_options", "contrast"], value: 1 }]),
    ).toEqual({
      set: [],
      reset: [],
    });
  });
});

test("every accent is a colour the config takes", () => {
  for (const accent of APP_ACCENTS.filter((accent) => accent !== "config")) {
    expect(changes({ accent })["accent_color"]).toMatch(/^#[0-9a-fA-F]{6}$/);
  }
});

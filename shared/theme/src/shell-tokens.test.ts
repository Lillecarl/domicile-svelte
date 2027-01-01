import { describe, expect, test } from "bun:test";

import { fontsOf, propertiesOf } from "./css";
import { DEFAULT_SCHEME, schemeNamed } from "./schemes";
import {
  mergedTokens,
  monoFontOf,
  pageLookOf,
  publishing,
  sameTokens,
  schemeSlugOf,
  tokensOf,
  valueIn,
} from "./shell-tokens";
import { themeOf } from "./tinted8";

const scheme = schemeNamed(DEFAULT_SCHEME);
if (scheme === undefined) throw new Error(`${DEFAULT_SCHEME} is not in schemes.json`);
const theme = themeOf(scheme);
const fonts = fontsOf({ text: '"DejaVu Serif"', mono: '"FreeMono"', scale: 1.3 });

describe("tokensOf", () => {
  test("a page laid out from the tokens wears the shell's properties and fonts", () => {
    const look = pageLookOf(tokensOf(theme, fonts), false);
    expect(look.properties).toEqual({
      ...propertiesOf(theme),
      "--ui-font": fonts.text,
      "--ui-font-mono": fonts.mono,
      "--ui-text-scale": "1.3",
    });
    expect(look.variant).toBe(theme.variant);
  });

  test("names the scheme and the monospace font for pages that draw them themselves", () => {
    const tokens = tokensOf(theme, fonts);
    expect(schemeSlugOf(tokens)).toBe(DEFAULT_SCHEME);
    expect(monoFontOf(tokens)).toBe(fonts.mono);
    expect([schemeSlugOf({}), monoFontOf({})]).toEqual([undefined, undefined]);
  });
});

describe("mergedTokens", () => {
  test("lays each token over, and keeps the rest of its category", () => {
    expect(
      mergedTokens({ colors: { a: "1", b: "2" }, fonts: { f: "x" } }, { colors: { b: "3" }, radii: { md: "0" } }),
    ).toEqual({ colors: { a: "1", b: "3" }, fonts: { f: "x" }, radii: { md: "0" } });
  });
});

describe("valueIn", () => {
  test("a value per condition picks the light one in a light page, else the base", () => {
    const value = { base: "#000000", _light: "#ffffff" };
    expect(valueIn(value, true)).toBe("#ffffff");
    expect(valueIn(value, false)).toBe("#000000");
    expect(valueIn({ base: "#000000" }, true)).toBe("#000000");
  });
});

describe("pageLookOf", () => {
  test("ignores categories that are no custom properties, and a variant that is neither", () => {
    expect(pageLookOf({ radii: { md: "0" }, scheme: { variant: "sepia" } }, false)).toEqual({ properties: {} });
  });
});

describe("publishing", () => {
  const own = { colors: { a: "1", b: "2" } };

  test("publishes the shell's own tokens with the file's over them", () => {
    expect(publishing(undefined, { colors: { b: "9" } }, own)).toEqual({
      file: { colors: { b: "9" } },
      publish: { colors: { a: "1", b: "9" } },
    });
  });

  test("reads the file's tokens under a change in force, and leaves a change that is already right", () => {
    const change = { value: { colors: { a: "1", b: "2" } }, written: null };
    expect(publishing(change, change.value, own)).toEqual({ file: {} });
  });

  test("publishes again when the shell's own tokens move", () => {
    const change = { value: { colors: { a: "0", b: "2" } }, written: null };
    expect(publishing(change, change.value, own).publish).toEqual(own);
  });

  test("a change the config ended leaves the file's tokens, and publishes over them again", () => {
    expect(publishing(undefined, {}, own)).toEqual({ file: {}, publish: own });
  });
});

describe("sameTokens", () => {
  test("ignores the order of keys", () => {
    expect(sameTokens({ a: { x: "1", y: "2" }, b: {} }, { b: {}, a: { y: "2", x: "1" } })).toBe(true);
    expect(sameTokens({ a: { x: "1" } }, { a: { x: "2" } })).toBe(false);
  });
});

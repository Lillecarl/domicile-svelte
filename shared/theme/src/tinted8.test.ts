import { describe, expect, test } from "bun:test";

import { contrast } from "./color";
import { propertiesOf } from "./css";
import { SCHEMES } from "./schemes";
import { paletteOf, type Scheme, themeOf } from "./tinted8";

// The styling specification's example: its required palette, and the
// variants its tables say the builder's formulas produce from it.
const example: Scheme = {
  system: "tinted8",
  slug: "example",
  name: "Example",
  author: "",
  variant: "dark",
  palette: {
    black: "#282c34",
    red: "#e06c75",
    green: "#98c379",
    yellow: "#e5c07b",
    blue: "#61afef",
    magenta: "#c678dd",
    cyan: "#56b6c2",
    white: "#e6e1cf",
  },
};

describe("paletteOf derives what a scheme leaves out, as the specification's example shows", () => {
  const palette = paletteOf(example);
  test.each([
    ["black", "bright", "#424957"],
    ["black", "dim", "#0d0f11"],
    ["red", "bright", "#eb9fa4"],
    ["red", "dim", "#db3441"],
    ["blue", "dim", "#2394f0"],
    ["white", "bright", "#fbfaf7"],
    ["white", "dim", "#d3c9a5"],
    ["gray", "normal", "#69a075"],
    ["gray", "dim", "#4d7e58"],
    ["orange", "normal", "#e5ae7b"],
    ["orange", "dim", "#e08e43"],
    ["brown", "normal", "#8f5b38"],
  ] as const)("%s-%s", (color, shade, hex) => {
    expect(palette[color][shade]).toBe(hex);
  });

  test("what the scheme sets, it keeps", () => {
    expect(paletteOf({ ...example, palette: { ...example.palette, "red-dim": "#ABCDEF" } }).red.dim).toBe("#abcdef");
  });
});

const named = (system: string, slug: string) => {
  const scheme = SCHEMES.find((s) => s.slug === slug);
  if (scheme === undefined) throw new Error(slug);
  return { ...scheme, system } as Scheme;
};

describe("base16 and base24 read as tinted8", () => {
  const base16: Scheme = {
    system: "base16",
    slug: "mocha16",
    name: "Catppuccin Mocha",
    author: "",
    variant: "dark",
    palette: {
      base00: "#1e1e2e",
      base01: "#313244",
      base02: "#45475a",
      base03: "#6c7086",
      base04: "#a6adc8",
      base05: "#cdd6f4",
      base06: "#f5e0dc",
      base07: "#b4befe",
      base08: "#f38ba8",
      base09: "#fab387",
      base0A: "#f9e2af",
      base0B: "#a6e3a1",
      base0C: "#94e2d5",
      base0D: "#89b4fa",
      base0E: "#cba6f7",
      base0F: "#f2cdcd",
    },
  };
  const tinted8 = paletteOf(named("tinted8", "catppuccin-mocha"));

  test("a dark scheme's anchors match the same scheme written in tinted8", () => {
    const palette = paletteOf(base16);
    for (const color of [
      "black",
      "white",
      "red",
      "green",
      "yellow",
      "blue",
      "magenta",
      "cyan",
      "orange",
      "gray",
    ] as const) {
      expect([color, palette[color].normal]).toEqual([color, tinted8[color].normal]);
    }
  });

  test("a dark scheme raises its background to base01 and quiets its text to base04", () => {
    const palette = paletteOf(base16);
    expect(palette.black.bright).toBe("#313244");
    expect(palette.white.dim).toBe("#a6adc8");
    expect(palette.gray.dim).toBe("#45475a");
  });

  test("base24 gives the recessed background and the bright colours", () => {
    const palette = paletteOf({
      ...base16,
      system: "base24",
      palette: { ...base16.palette, base10: "#181825", base12: "#eba0ac" },
    });
    expect(palette.black.dim).toBe("#181825");
    expect(palette.red.bright).toBe("#eba0ac");
  });

  test("a light scheme puts its background in white and its text in black", () => {
    const latte = themeOf({
      ...base16,
      variant: "light",
      palette: { ...base16.palette, base00: "#eff1f5", base01: "#e6e9ef", base04: "#6c6f85", base05: "#4c4f69" },
    });
    expect(latte.ui["ui.global.normal.background"]).toBe("#eff1f5");
    expect(latte.ui["ui.global.normal.foreground"]).toBe("#4c4f69");
    expect(latte.ui["ui.global.light.background"]).toBe("#e6e9ef");
    expect(latte.ui["ui.global.dark.foreground"]).toBe("#6c6f85");
  });
});

describe("every scheme in the database", () => {
  test.each(SCHEMES.map((scheme) => [scheme.slug, scheme] as const))("%s", (_, scheme) => {
    const theme = themeOf(scheme);
    const properties = propertiesOf(theme);
    for (const value of Object.values(properties)) expect(value).toMatch(/^#[0-9a-f]{6}$/u);
    // The text chosen for a fill reads on it at least as well as the other choice.
    expect(contrast(properties["--ui-accent-on"] ?? "", theme.ui["ui.accent.normal"])).toBeGreaterThan(1.5);
  });

  test("an accent from the config replaces the scheme's", () => {
    expect(themeOf(named("tinted8", "nord"), "#FF0080").ui["ui.accent.normal"]).toBe("#ff0080");
  });
});

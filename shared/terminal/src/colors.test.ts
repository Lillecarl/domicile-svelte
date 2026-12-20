import { describe, expect, it } from "bun:test";

import { pageSchemeOf, themeOf } from "@domicile-svelte/theme";

import { terminalColors } from "./colors";

describe("terminalColors", () => {
  it("draws on the page's own background with its text", () => {
    const theme = themeOf(pageSchemeOf(false));
    const colors = terminalColors(theme);
    expect(colors.background).toBe(theme.ui["ui.global.normal.background"]);
    expect(colors.foreground).toBe(theme.ui["ui.global.normal.foreground"]);
  });

  it("keeps black dark and white light in a light scheme", () => {
    const theme = themeOf(pageSchemeOf(true));
    const colors = terminalColors(theme);
    expect(colors.black).toBe(theme.palette.black.normal);
    expect(colors.white).toBe(theme.palette.white.normal);
    expect(colors.background).toBe(theme.palette.white.normal);
  });

  it("gives every one of the 16 ANSI colors a value", () => {
    const colors = terminalColors(themeOf(pageSchemeOf(false)));
    const ansi = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"] as const;
    for (const name of ansi) {
      const bright = `bright${name[0].toUpperCase()}${name.slice(1)}` as keyof typeof colors;
      expect(colors[name]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(colors[bright]).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

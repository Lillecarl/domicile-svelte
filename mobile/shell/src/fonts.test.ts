import { describe, expect, test } from "bun:test";

import { cssFamily, families, fontChoices } from "./fonts";

describe("families", () => {
  test("takes each line's first family, once each, sorted", () => {
    const listed = [
      "DejaVu Sans,DejaVu Sans Condensed",
      "Liberation Mono",
      "DejaVu Sans",
      "DejaVu Sans,DejaVu Sans Light",
      "",
    ].join("\n");
    expect(families(listed)).toEqual(["DejaVu Sans", "Liberation Mono"]);
  });

  test("leaves colour emoji out", () => {
    expect(families("Noto Color Emoji\nFreeMono\n")).toEqual(["FreeMono"]);
  });
});

describe("cssFamily", () => {
  test("quotes the family", () => {
    expect(cssFamily("Hack Nerd Font Mono")).toBe('"Hack Nerd Font Mono"');
  });

  test("escapes quotes and backslashes", () => {
    expect(cssFamily('A "B" \\ C')).toBe('"A \\"B\\" \\\\ C"');
  });
});

describe("fontChoices", () => {
  const fallback = { value: "", label: "Hack Nerd Font Mono", about: "The default" };

  test("lists the default, then each family by its CSS value", () => {
    expect(fontChoices(fallback, ["FreeMono"], "")).toEqual([fallback, { value: '"FreeMono"', label: "FreeMono" }]);
  });

  test("lists the default's own family once, as the default", () => {
    expect(fontChoices(fallback, ["FreeMono", "Hack Nerd Font Mono"], "")).toEqual([
      fallback,
      { value: '"FreeMono"', label: "FreeMono" },
    ]);
  });

  test("keeps a value the list lacks", () => {
    expect(fontChoices(fallback, ["FreeMono"], '"Iosevka"').at(-1)).toEqual({
      value: '"Iosevka"',
      label: '"Iosevka"',
      about: "Set in the config",
    });
  });
});

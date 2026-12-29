import type { Choice } from "./settings/registry";

/** The families fontconfig has, for the text and the monospace font lists. */
export type InstalledFonts = { readonly text: readonly string[]; readonly mono: readonly string[] };

/** `fc-list : family` lists every family a font file has, such as `DejaVu Sans,DejaVu Sans Condensed`. */
export const FC_TEXT = ["fc-list", ":", "family"];
export const FC_MONO = ["fc-list", ":spacing=mono", "family"];

/**
 * The first family of each line, sorted and once each. Colour emoji faces are
 * left out: fontconfig counts them as monospace, but they draw no text.
 */
export const families = (listed: string): string[] =>
  [
    ...new Set(
      listed
        .split("\n")
        .map((line) => line.split(",")[0]?.trim() ?? "")
        .filter((family) => family !== "" && !family.includes("Emoji")),
    ),
  ].sort((one, other) => one.localeCompare(other));

/** The family as a CSS font-family value. */
export const cssFamily = (family: string): string => `"${family.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

/**
 * A font setting's choices: its default, each other installed family, and the
 * value in use when the list lacks it, such as a family the config names.
 */
export const fontChoices = (fallback: Choice, installed: readonly string[], current: string): Choice[] => {
  const choices = [
    fallback,
    ...installed
      .filter((family) => family !== fallback.label)
      .map((family) => ({ value: cssFamily(family), label: family })),
  ];
  return choices.some((choice) => choice.value === current)
    ? choices
    : [...choices, { value: current, label: current, about: "Set in the config" }];
};

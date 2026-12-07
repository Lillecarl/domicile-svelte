import type { Theme } from "./tinted8";

const STRIPES = ["red", "orange", "yellow", "green", "cyan", "blue", "magenta"] as const;

/** A picture of `theme` as a data URL: its background, its text, and a stripe of each hue. */
export const swatchOf = (theme: Theme): string => {
  const { palette, ui } = theme;
  const stripes = STRIPES.map(
    (color, index) => `<rect x="${4 + index * 4}" y="20" width="4" height="8" fill="${palette[color].normal}"/>`,
  ).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 32">` +
    `<rect width="36" height="32" rx="6" fill="${ui["ui.global.normal.background"]}"/>` +
    `<rect x="4" y="6" width="28" height="4" rx="2" fill="${ui["ui.global.normal.foreground"]}"/>` +
    `<rect x="4" y="13" width="18" height="3" rx="1.5" fill="${ui["ui.global.dark.foreground"]}"/>` +
    `${stripes}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

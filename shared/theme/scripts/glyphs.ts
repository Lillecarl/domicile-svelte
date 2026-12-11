// Writes src/glyphs.ts from Nerd Fonts' glyphnames.json, of the release the
// desk's font comes from:
//
//   curl -fsSLO https://raw.githubusercontent.com/ryanoasis/nerd-fonts/v3.5.0/glyphnames.json
//   bun scripts/glyphs.ts glyphnames.json
//
// Each glyph becomes a named constant, "md-battery_charging_50" as
// mdBatteryCharging50, so code reads as the icon it shows. A bundle keeps
// only the constants it imports.

const file = process.argv[2];
if (file === undefined) throw new Error("usage: bun scripts/glyphs.ts <glyphnames.json>");

type Entry = { char: string; code: string };
const { METADATA, ...glyphs } = (await Bun.file(file).json()) as { METADATA: { version: string } } & Record<
  string,
  Entry
>;

const nameOf = (glyph: string): string =>
  glyph
    .split(/[-_]/)
    .filter((part) => part !== "")
    .map((part, index) => (index === 0 ? part : part[0]!.toUpperCase() + part.slice(1)))
    .join("");

const byName = new Map<string, string>();
for (const [glyph, { code }] of Object.entries(glyphs)) {
  const name = nameOf(glyph);
  const before = byName.get(name);
  if (before !== undefined && before !== code) throw new Error(`${glyph} and another glyph both make ${name}`);
  byName.set(name, code);
}

const lines = [...byName]
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .map(([name, code]) => `export const ${name} = "\\u{${code}}";`);
await Bun.write(
  new URL("../src/glyphs.ts", import.meta.url),
  [
    `// Nerd Fonts ${METADATA.version} glyphs by name. Written by scripts/glyphs.ts; do not edit.`,
    "// https://www.nerdfonts.com/cheat-sheet finds one by name or look.",
    "",
    ...lines,
    "",
  ].join("\n"),
);
console.error(`${byName.size} glyphs`);

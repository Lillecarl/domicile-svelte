// Writes src/schemes.json from a checkout of tinted-theming's schemes:
//
//   bun scripts/schemes.ts ~/Code/schemes
//
// One scheme per slug: tinted8 where it has one, else base24, else base16,
// because each later system is a superset of the one before.

import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";

import { paletteOf, type Scheme, type System } from "../src/tinted8";

const RANK: Record<System, number> = { base16: 0, base24: 1, tinted8: 2 };

type Raw = Record<string, unknown>;

const text = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);

const read = (system: System, file: string, raw: Raw): Scheme | undefined => {
  const meta = (system === "tinted8" ? raw.scheme : raw) as Raw | undefined;
  const palette = raw.palette as Record<string, string> | undefined;
  const variant = raw.variant;
  if (meta === undefined || palette === undefined || (variant !== "dark" && variant !== "light")) return undefined;
  const family = text(meta.family);
  const style = text(meta.style);
  const name = text(meta.name) ?? [family, style].filter(Boolean).join(" ");
  return {
    system,
    slug: text(meta.slug) ?? basename(file, ".yaml"),
    name,
    author: text(meta.author) ?? "",
    variant,
    palette,
  };
};

const root = process.argv[2];
if (root === undefined) throw new Error("usage: bun scripts/schemes.ts <tinted-theming/schemes checkout>");

const bySlug = new Map<string, Scheme>();
for (const system of ["base16", "base24", "tinted8"] as const) {
  for (const file of (await readdir(join(root, system))).filter((name) => name.endsWith(".yaml")).sort()) {
    const scheme = read(system, file, Bun.YAML.parse(await Bun.file(join(root, system, file)).text()) as Raw);
    if (scheme === undefined) {
      console.error(`skipped ${system}/${file}: no palette or variant`);
      continue;
    }
    try {
      paletteOf(scheme);
    } catch (error) {
      console.error(`skipped ${system}/${file}: ${String(error)}`);
      continue;
    }
    const held = bySlug.get(scheme.slug);
    if (held === undefined || RANK[scheme.system] > RANK[held.system]) bySlug.set(scheme.slug, scheme);
  }
}

const schemes = [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
await Bun.write(join(import.meta.dir, "../src/schemes.json"), `${JSON.stringify(schemes)}\n`);

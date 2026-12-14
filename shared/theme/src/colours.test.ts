import { expect, test } from "bun:test";
import { join, relative } from "node:path";

// A colour comes from the theme's custom properties, so a scheme reaches it.
// These literals are the exceptions: each is black or white over a picture,
// or a colour no scheme should change.
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  // Black where no picture is: a blanked screen, a frozen frame, the lock's picture box.
  "desktop/shell/src/Desktop.svelte": ["#000"],
  "shared/lock/src/Lock.svelte": ["#000"],
  "shared/portals/src/Frozen.svelte": ["#000"],
  // White text and a dark veil over the video itself.
  "shared/pip/src/Video.svelte": ["#fff", "#000", "#0006"],
  "mobile/apps/camera/src/Camera.svelte": ["#000", "#fff"],
  // The colour picker draws the colour space, and a thumb that shows on any colour.
  "shared/browser/src/PagePicker.svelte": ["#000000", "#000", "#fff"],
  // Each critter's logo colour, and the black of a mouth.
  "shared/chase/src/Chase.svelte": ["#7ebae4", "#ffd43b", "#4285f4", "#000"],
  // An extension picks its badge's fill, and Chromium writes white on it.
  "shared/bar-extensions/src/Extensions.svelte": ["#fff"],
  // Pages of their own, which the desk's theme does not reach yet.
  "mobile/apps/phone/src/Phone.svelte": [
    "#121316",
    "#1d1f24",
    "#2a2d34",
    "#e9eaee",
    "#9a9ea8",
    "#3b82f6",
    "#22a559",
    "#e5484d",
    "#1b2438",
  ],
  "mobile/apps/messages/src/Messages.svelte": [
    "#121316",
    "#1d1f24",
    "#2a2d34",
    "#e9eaee",
    "#9a9ea8",
    "#3b82f6",
    "#ef4444",
  ],
};

const ROOT = join(import.meta.dir, "../../..");
const HEX = /(?<=^|[\s:"'(,])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;

const literals = async (): Promise<Map<string, Set<string>>> => {
  const found = new Map<string, Set<string>>();
  for (const pattern of ["{desktop,mobile,shared}/**/src/**/*.svelte", "{desktop,mobile,shared}/**/src/**/*.ts"]) {
    for await (const path of new Bun.Glob(pattern).scan({ cwd: ROOT })) {
      if (path.includes("node_modules") || path.startsWith("shared/theme/") || path.endsWith(".test.ts")) continue;
      const text = await Bun.file(join(ROOT, path)).text();
      const hits = new Set((text.match(HEX) ?? []).map((hex) => hex.toLowerCase()));
      if (hits.size > 0) found.set(relative(ROOT, join(ROOT, path)), hits);
    }
  }
  return found;
};

test("colours outside the theme are only the allowed literals", async () => {
  const stray: string[] = [];
  for (const [path, hits] of await literals()) {
    for (const hex of hits) if (!(ALLOWED[path] ?? []).includes(hex)) stray.push(`${path}: ${hex}`);
  }
  expect(stray).toEqual([]);
});

test("every allowed literal is still in use", async () => {
  const found = await literals();
  const stale = Object.entries(ALLOWED).flatMap(([path, hexes]) =>
    hexes.filter((hex) => !found.get(path)?.has(hex)).map((hex) => `${path}: ${hex}`),
  );
  expect(stale).toEqual([]);
});

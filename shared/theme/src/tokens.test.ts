import { expect, test } from "bun:test";
import { join } from "node:path";

import { propertiesOf } from "./css";
import { DEFAULT_SCHEME, schemeNamed } from "./schemes";
import { themeOf } from "./tinted8";

// A var() of a token nobody sets draws nothing and fails no check:
// Screen time's bars and pressed button were invisible on fp4 that way.
const ROOT = join(import.meta.dir, "../../..");
const USED = /var\((--(?:ui|palette)-[a-z0-9-]+)/g;
const DECLARED = /(--(?:ui|palette)-[a-z0-9-]+)\s*:/g;
const NAMED = /["'`](--(?:ui|palette)-[a-z0-9-]+)["'`]/g;

const tokens = async () => {
  const used = new Map<string, string[]>();
  const defined = new Set<string>();
  for await (const path of new Bun.Glob("{desktop,extensions,mobile,shared}/**/src/**/*.{svelte,ts}").scan({
    cwd: ROOT,
  })) {
    if (path.includes("node_modules") || path.endsWith(".test.ts")) continue;
    const text = await Bun.file(join(ROOT, path)).text();
    for (const [, name] of text.matchAll(USED)) used.set(name!, [...(used.get(name!) ?? []), path]);
    for (const [, name] of [...text.matchAll(DECLARED), ...text.matchAll(NAMED)]) defined.add(name!);
  }
  const scheme = schemeNamed(DEFAULT_SCHEME);
  if (scheme === undefined) throw new Error(`no scheme ${DEFAULT_SCHEME}`);
  for (const name of Object.keys(propertiesOf(themeOf(scheme)))) defined.add(name);
  return { used, defined };
};

test("every theme token a component reads is one the theme or a component sets", async () => {
  const { used, defined } = await tokens();
  const unset = [...used].filter(([name]) => !defined.has(name)).map(([name, paths]) => `${name}: ${paths.join(", ")}`);
  expect(unset).toEqual([]);
});

test("the token rule sees a var() of an unset token", () => {
  expect([..."background: var(--ui-accent);".matchAll(USED)].map(([, name]) => name)).toEqual(["--ui-accent"]);
});

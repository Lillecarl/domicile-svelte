/**
 * The Permissions page: a page per app and per site, with a switch for each
 * permission. They read and write the `allow` lines, so the browser and these
 * pages keep one source.
 */
import type { WebViewPermission } from "@domicile-desktop/sdk/webview-element";
import { bare, forget, grantLines, granted, type Grants, parseGrants, remember } from "@domicile-svelte/browser/grants";
import { PERMISSION_NAMES } from "@domicile-svelte/browser/permissions";

import type { Entry, Page } from "./registry";

const PRIVACY = "privacy";
const PERMISSIONS = Object.keys(PERMISSION_NAMES) as WebViewPermission[];

/** An app the drawer lists, with the origin its permissions are granted to, if it has one. */
export type GrantableApp = { readonly id: string; readonly name: string; readonly origin?: string };

type Holder = { readonly origin: string; readonly title: string; readonly section: "Apps" | "Sites" };

const grantedNames = (grants: Grants, origin: string): string[] =>
  PERMISSIONS.filter((permission) => granted(grants, origin, [permission])).map(
    (permission) => PERMISSION_NAMES[permission],
  );

/**
 * The apps that take permissions, those with a grant first, then the
 * rest, each A–Z; then the other origins with a grant, as "Sites".
 */
const holders = (apps: readonly GrantableApp[], grants: Grants): Holder[] => {
  const named = new Map<string, string>();
  for (const { name, origin } of apps) {
    if (origin !== undefined && !named.has(bare(origin))) {
      named.set(bare(origin), name);
    }
  }
  const holds = (origin: string) => grantedNames(grants, origin).length > 0;
  const appHolders = [...named]
    .map(([origin, title]): Holder => ({ origin, title, section: "Apps" }))
    .toSorted((a, b) => Number(holds(b.origin)) - Number(holds(a.origin)) || a.title.localeCompare(b.title));
  const sites = [...grants.keys()]
    .filter((origin) => !named.has(origin))
    .map((origin): Holder => ({ origin, title: origin.replace(/^https:\/\//u, ""), section: "Sites" }))
    .toSorted((a, b) => a.title.localeCompare(b.title));
  return [...appHolders, ...sites];
};

/**
 * A page under Permissions for each app and site, its link there, and a
 * switch per permission on it. `set` takes the new `allow` lines.
 */
export const grantPages = (
  apps: readonly GrantableApp[],
  allow: readonly string[],
  set: (lines: string[]) => void,
): { pages: Page[]; entries: Entry[] } => {
  const grants = parseGrants(allow);
  const found = holders(apps, grants);
  const pages = found.map(({ origin, title }): Page => ({
    id: `grants:${origin}`,
    title,
    parent: PRIVACY,
    about: `What ${title} may use with no prompt`,
  }));
  const entries = found.flatMap(({ origin, title, section }): Entry[] => {
    const page = `grants:${origin}`;
    const names = grantedNames(grants, origin);
    return [
      {
        key: `page:${page}`,
        page: PRIVACY,
        section,
        title,
        about: names.length === 0 ? "Nothing allowed" : names.join(", "),
        control: { kind: "page", page },
        value: () => undefined,
      },
      ...PERMISSIONS.map((permission): Entry => ({
        key: `${page}:${permission}`,
        page,
        title: PERMISSION_NAMES[permission],
        words: "permission allow grant",
        control: { kind: "toggle" },
        value: () => granted(grants, origin, [permission]),
        set: (on) => set(grantLines((on === true ? remember : forget)(grants, origin, [permission]))),
      })),
    ];
  });
  return { pages, entries };
};

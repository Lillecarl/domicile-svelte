import { optionalContext } from "@domicile-svelte/svelte";

/** An origin's permissions, granted ahead: no prompt for them. */
export type Grants = ReadonlyMap<string, ReadonlySet<string>>;

/** `origin` as grants key it: no trailing slash. */
export const bare = (origin: string) => origin.replace(/\/+$/u, "");

/**
 * Lines of `ORIGIN PERMISSION…`, such as
 * `domicile://app-e857… camera microphone`. Blank lines and lines with no
 * permission grant nothing.
 */
export const parseGrants = (lines: readonly string[]): Grants => {
  const grants = new Map<string, Set<string>>();
  for (const line of lines) {
    const [origin, ...permissions] = line.trim().split(/\s+/u);
    if (origin === undefined || origin === "" || permissions.length === 0) {
      continue;
    }
    const known = grants.get(bare(origin)) ?? new Set<string>();
    for (const permission of permissions) {
      known.add(permission);
    }
    grants.set(bare(origin), known);
  }
  return grants;
};

/** Whether `grants` cover every one of `permissions` for `origin`; never for none. */
export const granted = (grants: Grants, origin: string, permissions: readonly string[]): boolean => {
  const known = grants.get(bare(origin));
  return known !== undefined && permissions.length > 0 && permissions.every((each) => known.has(each));
};

/**
 * Whether the browser keeps an answer for `origin` itself. It does for a
 * site, and never for an app's `domicile://` page, which would then ask again
 * on each request, such as each switch of camera.
 */
export const keepsAnswers = (origin: string): boolean => /^(https?|chrome-extension):\/\//u.test(origin);

/** `grants` with `permissions` added for `origin`. */
export const remember = (grants: Grants, origin: string, permissions: readonly string[]): Grants => {
  const known = new Set(grants.get(bare(origin)));
  for (const permission of permissions) {
    known.add(permission);
  }
  return new Map(grants).set(bare(origin), known);
};

/** `grants` with `permissions` taken from `origin`; an origin left with none is dropped. */
export const forget = (grants: Grants, origin: string, permissions: readonly string[]): Grants => {
  const known = new Set(grants.get(bare(origin)));
  for (const permission of permissions) {
    known.delete(permission);
  }
  const next = new Map(grants);
  if (known.size === 0) {
    next.delete(bare(origin));
    return next;
  }
  return next.set(bare(origin), known);
};

/** `grants` as the lines `parseGrants` reads: one an origin, in the order they came. */
export const grantLines = (grants: Grants): string[] =>
  [...grants].map(([origin, permissions]) => [origin, ...permissions].join(" "));

/** What a shell allows its pages with no prompt, and what it calls the apps that ask. */
export class PermissionGrants {
  lines = $state.raw<readonly string[]>([]);
  /** The name of the installed app at an origin; none for a site. */
  nameOf: (origin: string) => string | undefined = () => undefined;
  readonly #grants = $derived(parseGrants(this.lines));

  allows = (origin: string, permissions: readonly string[]): boolean => granted(this.#grants, origin, permissions);
}

const context = optionalContext<PermissionGrants>();

/** Give the windows under this component permissions granted ahead, to set. */
export const provideGrants = (): PermissionGrants => context.provide(new PermissionGrants());

/** The grants a shell gave, or none. */
export const useGrants = (): PermissionGrants => context.use() ?? new PermissionGrants();

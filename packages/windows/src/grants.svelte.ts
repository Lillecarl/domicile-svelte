import { getContext, setContext } from "svelte";

/** An origin's permissions, granted ahead: no prompt for them. */
export type Grants = ReadonlyMap<string, ReadonlySet<string>>;

const bare = (origin: string) => origin.replace(/\/+$/u, "");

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

/** What a shell allows its pages with no prompt. */
export class PermissionGrants {
  lines = $state.raw<readonly string[]>([]);
  readonly #grants = $derived(parseGrants(this.lines));

  allows = (origin: string, permissions: readonly string[]): boolean => granted(this.#grants, origin, permissions);
}

const key = Symbol("permission-grants");

/** Give the windows under this component permissions granted ahead, to set. */
export const provideGrants = (): PermissionGrants => setContext(key, new PermissionGrants());

/** The grants a shell gave, or none. */
export const useGrants = (): PermissionGrants =>
  getContext<PermissionGrants | undefined>(key) ?? new PermissionGrants();

/**
 * Values set in the Settings app, by shell option key. They win over the
 * config's `shell_options` until Reset hands a key back.
 */

export const OVERRIDES = "phone.settings";

// A key's value is checked against its option when it is read, as the
// config's are: what is kept here is whatever was set.
export type Overrides = Readonly<Record<string, unknown>>;

/** The kept overrides, or none for nothing kept or text that is no object. */
export const readOverrides = (text: string | null): Overrides => {
  if (text === null) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Overrides) : {};
  } catch {
    return {};
  }
};

/**
 * `overrides` with a scheme name kept under `theme` moved to `scheme`: `theme`
 * holds token overrides, and a name there is a scheme chosen in an older shell.
 */
export const migratedOverrides = (overrides: Overrides): Overrides => {
  const { theme, ...rest } = overrides;
  if (typeof theme !== "string") return overrides;
  return "scheme" in rest ? rest : { ...rest, scheme: theme };
};

/**
 * `overrides` with `key` set to `value`, or handed back for `undefined` and
 * for the config's own value: kept, that would hide the config's next change.
 */
export const withOverride = (overrides: Overrides, key: string, value: unknown, configured?: unknown): Overrides => {
  const rest = Object.fromEntries(Object.entries(overrides).filter(([each]) => each !== key));
  return value === undefined || JSON.stringify(value) === JSON.stringify(configured) ? rest : { ...rest, [key]: value };
};

/** The config's options with the overrides over them, for `readOptions`. */
export const overlaid = (given: Readonly<Record<string, unknown>> | undefined, overrides: Overrides): Overrides => ({
  ...given,
  ...overrides,
});

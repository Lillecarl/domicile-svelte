/** D-Bus values as the desktop's bridge writes them in JSON. */

/** An `ay`, which arrives as an array of numbers. */
export const bytesOf = (value: unknown): Uint8Array | undefined =>
  Array.isArray(value) && value.every((each) => typeof each === "number") ? Uint8Array.from(value) : undefined;

/** The `v` of an `a{sv}` entry, written as `{ signature, value }`. */
export const variant = (dict: unknown, key: string): unknown => {
  if (typeof dict !== "object" || dict === null || !(key in dict)) return undefined;
  const entry: unknown = (dict as Record<string, unknown>)[key];
  return typeof entry === "object" && entry !== null && "value" in entry ? entry.value : undefined;
};

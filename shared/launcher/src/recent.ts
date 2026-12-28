/** The rows run most recently, by key, newest first. */
export type Recent = readonly string[];

/** How many recent rows are kept. */
export const RECENT_KEPT = 8;

/** The list as kept in storage; anything unreadable starts over. */
export const readRecent = (text: string | null): Recent => {
  try {
    const parsed: unknown = JSON.parse(text ?? "[]");
    if (!Array.isArray(parsed)) {
      return [];
    }
    const keys = parsed.filter((key): key is string => typeof key === "string");
    return [...new Set(keys)].slice(0, RECENT_KEPT);
  } catch {
    // Text that is no JSON is a list that starts over, not a fault.
    return [];
  }
};

/** `recent` with `key` run now: first, once, and the oldest past RECENT_KEPT dropped. */
export const ranRecently = (recent: Recent, key: string): Recent =>
  [key, ...recent.filter((each) => each !== key)].slice(0, RECENT_KEPT);

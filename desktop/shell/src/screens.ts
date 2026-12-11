/**
 * The monitors as the shell lays them out: where each is on the page, whether
 * it is the main one, and the settings the `screens` option gives it.
 */

/** The main monitor has the windows and everything that opens over them; an off one, a bar. */
export type Role = "main" | "off";

export type Screen = {
  readonly name: string;
  /** In page pixels, from the page's top-left corner. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly role: Role;
  /** Its `key=value` pairs from the `screens` option, `role` among them. */
  readonly settings: ReadonlyMap<string, string>;
};

/** A line of the `screens` option: the monitor it is for, or `*` for every one, and its pairs. */
export type ScreenRule = { readonly name: string; readonly settings: ReadonlyMap<string, string> };

/** `NAME key=value...` lines as rules, and the lines that are not that shape. */
export const parseScreens = (lines: readonly string[]): { rules: ScreenRule[]; bad: string[] } => {
  const rules: ScreenRule[] = [];
  const bad: string[] = [];
  for (const line of lines) {
    const [name, ...pairs] = line.trim().split(/\s+/);
    const settings = new Map<string, string>();
    for (const pair of pairs) {
      const at = pair.indexOf("=");
      if (at > 0) {
        settings.set(pair.slice(0, at), pair.slice(at + 1));
      }
    }
    if (name === undefined || name === "" || settings.size !== pairs.length) {
      bad.push(line);
    } else {
      rules.push({ name, settings });
    }
  }
  return { rules, bad };
};

/** The pairs every rule for `name` gives, a later line over an earlier one. */
export const settingsOf = (rules: readonly ScreenRule[], name: string): Map<string, string> =>
  new Map(rules.filter((rule) => rule.name === "*" || rule.name === name).flatMap((rule) => [...rule.settings]));

/** A setting that holds a comma-separated list, or `fallback` when it is not set. */
export const listSetting = (screen: Screen, key: string, fallback: readonly string[]): readonly string[] => {
  const value = screen.settings.get(key);
  return value === undefined ? fallback : value.split(",").filter((item) => item !== "");
};

/**
 * One side's items in the order `listed` names them, then the rest of
 * `side` in their default order. Names `side` lacks stay out, so a list
 * cannot move an item to the other side.
 */
export const sideOrder = (side: readonly string[], listed: readonly string[]): readonly string[] => {
  const first = [...new Set(listed)].filter((name) => side.includes(name));
  return [...first, ...side.filter((name) => !first.includes(name))];
};

type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** Where a screen's windows go: under its bar, `gutter` in from each edge. */
export const roomOf = ({ x, y, width, height }: Box, bar: number, gutter: number): Box => ({
  x: x + gutter,
  y: y + bar + gutter,
  width: Math.max(0, width - 2 * gutter),
  height: Math.max(0, height - bar - 2 * gutter),
});

type Display = {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/**
 * The screens, left to right. The main one is the first set `role=main`, or
 * else the first not set `role=off`, or else the first. A desk not described
 * yet, or with no displays, is one main screen the size of `page`.
 */
export const screensOf = (
  displays: readonly Display[] | undefined,
  rules: readonly ScreenRule[],
  page: { readonly width: number; readonly height: number },
): Screen[] => {
  const shown =
    displays === undefined || displays.length === 0 ? [{ name: "page", x: 0, y: 0, ...page }] : [...displays];
  shown.sort((a, b) => a.x - b.x || a.y - b.y);
  const left = Math.min(...shown.map(({ x }) => x));
  const top = Math.min(...shown.map(({ y }) => y));
  const settings = shown.map(({ name }) => settingsOf(rules, name));
  const chosen =
    [
      settings.findIndex((each) => each.get("role") === "main"),
      settings.findIndex((each) => each.get("role") !== "off"),
    ].find((index) => index !== -1) ?? 0;
  return shown.map(({ name, x, y, width, height }, index) => ({
    name,
    x: x - left,
    y: y - top,
    width,
    height,
    role: index === chosen ? "main" : "off",
    settings: settings[index] ?? new Map(),
  }));
};

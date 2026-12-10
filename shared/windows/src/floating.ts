/**
 * Which windows float over the strip, and at what size. Ported in part from
 * manganese's floating rules (window-management/docs/WINDOW-MANAGEMENT.md).
 */
import type { Size } from "./overview";

/** Regular expressions on a window's Wayland app id and title; one given and unmatched fails the rule. */
export type FloatRule = { readonly app?: RegExp; readonly title?: RegExp };

/** The smallest a float gets. */
export const LEAST: Size = { width: 240, height: 120 };

/** A float's size when its window names none. */
const FALLBACK: Size = { width: 480, height: 640 };

const SEPARATOR = " | ";

/**
 * Rules from the shell option's lines: `APP` or `APP | TITLE`, each a regular
 * expression, an empty one matching anything. A line that does not compile is
 * left out, and named in `bad`.
 */
export const parseRules = (lines: readonly string[]): { rules: FloatRule[]; bad: string[] } => {
  const rules: FloatRule[] = [];
  const bad: string[] = [];
  for (const line of lines) {
    const at = line.indexOf(SEPARATOR);
    const [app, title] =
      at === -1 ? [line.trim(), ""] : [line.slice(0, at).trim(), line.slice(at + SEPARATOR.length).trim()];
    if (app === "" && title === "") {
      continue;
    }
    try {
      rules.push({
        ...(app === "" ? {} : { app: new RegExp(app, "u") }),
        ...(title === "" ? {} : { title: new RegExp(title, "u") }),
      });
    } catch {
      bad.push(line);
    }
  }
  return { rules, bad };
};

/** What decides whether a client window opens floating. */
export type Opening = { readonly dialog: boolean; readonly desktopId: string; readonly title: string };

/** Whether a client window opens floating: a dialog, as sway floats one, or one a rule matches. */
export const opensFloating = (window: Opening, rules: readonly FloatRule[]): boolean =>
  window.dialog ||
  rules.some(({ app, title }) => (app?.test(window.desktopId) ?? true) && (title?.test(window.title) ?? true));

/** A client window as its first frame shows it: `width` is undefined before that frame. */
export type Framed = Opening & {
  readonly appId: string;
  readonly width?: number | undefined;
  readonly transientFor?: string | undefined;
};

/**
 * Whether each open client window opened floating, decided at its first
 * frame, where a rule sees the title it has then. A parent can come after that
 * frame (GTK does this), and the window then floats as a dialog too.
 */
export const openedFloating = (
  before: ReadonlyMap<string, boolean>,
  windows: readonly Framed[],
  rules: readonly FloatRule[],
): ReadonlyMap<string, boolean> =>
  new Map(
    windows.flatMap((window): [string, boolean][] => {
      const was = before.get(window.appId);
      if (was !== undefined) {
        return [[window.appId, was || window.transientFor !== undefined]];
      }
      return window.width === undefined ? [] : [[window.appId, opensFloating(window, rules)]];
    }),
  );

/** A float of `wanted` size, or the fallback, no smaller than {@link LEAST} and no larger than `room`. */
export const floatSize = (wanted: Partial<Size> | undefined, room: Size): Size => {
  const fit = (size: number | undefined, fallback: number, least: number, most: number) =>
    Math.min(Math.max(size !== undefined && size > 0 ? size : fallback, least), most);
  return {
    width: fit(wanted?.width, FALLBACK.width, LEAST.width, room.width),
    height: fit(wanted?.height, FALLBACK.height, LEAST.height, room.height),
  };
};

/** A float's size after a resize drag moved its bottom right corner `by`. */
export const resized = (from: Size, by: { x: number; y: number }, room: Size): Size => ({
  width: Math.min(Math.max(from.width + by.x, LEAST.width), room.width),
  height: Math.min(Math.max(from.height + by.y, LEAST.height), room.height),
});

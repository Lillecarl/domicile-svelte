/**
 * What any layout is told of the windows, and what it owes the desktop.
 * The strip (strip.ts) is one layout; these hold for every layout.
 */

/** Every open window, parked ones too. */
export type Open = { readonly tiled: readonly string[]; readonly floating: readonly string[] };

/** A page as a layout needs it. */
export type PageFacts = {
  readonly key: string;
  readonly url: string;
  readonly profile: string | undefined;
  /** Whether `reopen` may open it again once it closes: not private, not an app, a web address. */
  readonly kept: boolean;
};

/** Where a window came from: the page it opened from, the window it is a dialog of, the agent seat. */
export type Origin = { readonly opener?: string; readonly parent?: string; readonly agent?: string };

/** What a step owes the desktop, in order. */
export type Owed =
  | { readonly kind: "focus"; readonly key: string; readonly warp: boolean }
  /** No window has the keyboard: the shell takes it. */
  | { readonly kind: "shell" }
  /** A native window or the overview took the keyboard: a page that had it lets go. */
  | { readonly kind: "release" }
  | {
      readonly kind: "open";
      readonly url: string;
      readonly profile: string | undefined;
      /** The tab ask it answers, which lapses if no page comes. */
      readonly ask: number | undefined;
    };

/**
 * `owed` as it is paid: of the keyboard handoffs, a focus or the shell, only
 * the last. Paid in turn, an earlier one focuses a window for a moment, and
 * its echo reads as the user choosing it.
 */
export const payable = (owed: readonly Owed[]): Owed[] => {
  const last = owed.findLastIndex((each) => each.kind === "focus" || each.kind === "shell");
  return owed.filter((each, at) => at === last || (each.kind !== "focus" && each.kind !== "shell"));
};

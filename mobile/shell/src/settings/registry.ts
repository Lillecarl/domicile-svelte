/**
 * The phone's Settings app as data: pages in a tree, and entries on them,
 * each with the control that suits its value. Search is a filter over the
 * entries, so every setting is found the same way.
 */

import type { FileChooserFilter } from "@domicile-desktop/sdk/portal";
import { fold } from "@domicile-svelte/svelte";

/** A value one of the choices names, with how the list shows it. */
export type Choice = { readonly value: string; readonly label: string; readonly about?: string };

/** A labelled stop on a slider's track. */
export type Mark = { readonly value: number; readonly label: string };

export type Control =
  | { readonly kind: "toggle" }
  /** Up to three choices show as buttons in the row; more open a list. */
  | { readonly kind: "choice"; readonly choices: readonly Choice[] }
  /** A whole number between limits: minus and plus, and the number typed. */
  | {
      readonly kind: "stepper";
      readonly min: number;
      readonly max: number;
      readonly step: number;
      readonly unit?: string;
    }
  | SliderControl
  /** With `refused`, what it says of the text shows under it, and the text is not saved. */
  | {
      readonly kind: "text";
      readonly placeholder?: string;
      readonly refused?: (text: string) => string | undefined;
    }
  /** A file's path, chosen in the shell's file chooser among the files `filter` takes. */
  | { readonly kind: "file"; readonly filter: FileChooserFilter }
  /** One entry a line, such as globs or permission lines. */
  | { readonly kind: "lines" }
  /** With `confirm`, the first tap shows it and only a second tap runs the action. */
  | { readonly kind: "action"; readonly run: () => void; readonly confirm?: string }
  /** A value to read, not to change. */
  | { readonly kind: "info" }
  | { readonly kind: "page"; readonly page: string };

/**
 * A number on a track. Marks name points on it, and a tap on one sets it; with
 * `precise` it also nudges by `step` and takes a typed value.
 */
export type SliderControl = {
  readonly kind: "slider";
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
  readonly marks?: readonly Mark[];
  readonly precise?: boolean;
  /** The only values it takes, evenly spaced on the track, for a range whose useful values are not. */
  readonly stops?: readonly number[];
  /** How the value reads, such as "130 %"; the number with its unit otherwise. */
  readonly format?: (value: number) => string;
};

export type Value = boolean | number | string | readonly string[] | undefined;

export type Entry = {
  /** Unique across the app; a shell option's key for one. */
  readonly key: string;
  readonly page: string;
  readonly title: string;
  readonly about?: string;
  /** More words search finds it by. */
  readonly words?: string;
  readonly control: Control;
  readonly value: () => Value;
  readonly set?: (value: Value) => void;
  /** Whether a value set here hides the config's, which `reset` hands back. */
  readonly overridden?: () => boolean;
  readonly reset?: () => void;
  /** Shown under the row: a caveat, such as the greeter keeping the config's value. */
  readonly note?: string;
  /** Shown under the row at all times: which programs read the setting, as far as known. */
  readonly readBy?: string;
  /** The header it sits under on its page; entries without one come first, under none. */
  readonly section?: string;
};

export type Page = {
  readonly id: string;
  readonly title: string;
  readonly parent?: string;
  /** What the page holds, under its link. */
  readonly about?: string;
  /** A glyph beside its link. */
  readonly icon?: string;
  /** The header its link sits under on its parent page. */
  readonly section?: string;
  /** The order of its own headers; a header left out follows them, in the order it first comes. */
  readonly sections?: readonly string[];
};

export const ROOT = "root";

/** The limits of a slider's track: its values, or the indexes of its stops. */
export const track = ({ min, max, step, stops }: SliderControl) =>
  stops === undefined ? { min, max, step } : { min: 0, max: stops.length - 1, step: 1 };

/** Where `value` sits on the track: itself, or the index of its nearest stop. */
export const onTrack = ({ stops }: SliderControl, value: number): number =>
  stops === undefined
    ? value
    : stops.reduce((best, stop, index) => (Math.abs(stop - value) < Math.abs(stops[best] - value) ? index : best), 0);

/** The value at a point on the track. */
export const offTrack = ({ stops }: SliderControl, at: number): number =>
  stops === undefined ? at : (stops[at] ?? at);

/**
 * A page's entries by header: those without one first, then the headers in
 * `order`, then the rest in the order each first comes.
 */
export const sections = (
  entries: readonly Entry[],
  order: readonly string[] = [],
): { title: string | undefined; entries: Entry[] }[] => {
  const grouped = new Map<string | undefined, Entry[]>(
    entries.some((entry) => entry.section === undefined) ? [[undefined, []]] : [],
  );
  for (const entry of entries) {
    grouped.set(entry.section, [...(grouped.get(entry.section) ?? []), entry]);
  }
  const rank = (title: string | undefined) =>
    title === undefined ? -1 : order.includes(title) ? order.indexOf(title) : order.length;
  return [...grouped].map(([title, entries]) => ({ title, entries })).sort((a, b) => rank(a.title) - rank(b.title));
};

/** The titles from the root down to `page`, the root left out. */
export const trail = (pages: readonly Page[], page: string): string[] => {
  const byId = new Map(pages.map((each) => [each.id, each]));
  const titles: string[] = [];
  for (
    let at = byId.get(page);
    at !== undefined && at.id !== ROOT;
    at = at.parent === undefined ? undefined : byId.get(at.parent)
  ) {
    titles.unshift(at.title);
  }
  return titles;
};

/**
 * Entries every word of `query` is in, by title, words, about or page trail;
 * a title match first. Page links are left out: their entries are found
 * themselves.
 */
export const search = (entries: readonly Entry[], pages: readonly Page[], query: string): Entry[] => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const scored = entries.flatMap((entry) => {
    if (entry.control.kind === "page") {
      return [];
    }
    const title = fold(entry.title);
    const text = fold([entry.title, entry.words, entry.about, ...trail(pages, entry.page)].join(" "));
    if (!words.every((word) => text.includes(word))) {
      return [];
    }
    const inTitle = words.filter((word) => title.includes(word)).length;
    return [{ entry, score: inTitle * 2 + (title.startsWith(words[0] ?? "") ? 1 : 0) }];
  });
  return scored.toSorted((a, b) => b.score - a.score).map(({ entry }) => entry);
};

/** How a value reads in a row. */
export const shown = (control: Control, value: Value): string => {
  if (value === undefined) {
    return "";
  }
  switch (control.kind) {
    case "toggle":
      return value === true ? "On" : "Off";
    case "choice":
      return control.choices.find((choice) => choice.value === value)?.label ?? String(value);
    case "slider":
      return typeof value === "number" && control.format !== undefined
        ? control.format(value)
        : `${String(value)}${control.unit === undefined ? "" : ` ${control.unit}`}`;
    case "stepper":
      return `${String(value)}${control.unit === undefined ? "" : ` ${control.unit}`}`;
    case "lines":
      return Array.isArray(value) ? (value.length === 0 ? "None" : `${value.length.toString()} set`) : "";
    case "file":
      return value === "" ? "None" : String(value).slice(String(value).lastIndexOf("/") + 1);
    default:
      return Array.isArray(value) ? value.join(", ") : String(value);
  }
};

/** `value` held to the control's limits and step, so a typed number lands on the track. */
export const fitted = (control: { min: number; max: number; step: number }, value: number): number => {
  const stepped = Math.round((value - control.min) / control.step) * control.step + control.min;
  const decimals = (control.step.toString().split(".")[1] ?? "").length;
  return Number(Math.min(control.max, Math.max(control.min, stepped)).toFixed(decimals));
};

/**
 * A tap on an action: whether it runs now, and whether its question shows
 * after. One with `confirm` runs only on the tap after the question.
 */
export const actionTapped = (asking: boolean, confirm: string | undefined): { run: boolean; asking: boolean } =>
  confirm !== undefined && !asking ? { run: false, asking: true } : { run: true, asking: false };

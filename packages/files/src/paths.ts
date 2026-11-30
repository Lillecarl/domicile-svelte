/** Paths, listings and the commands that change files: pure functions. */

export type Entry = {
  readonly name: string;
  readonly folder: boolean;
  /** In bytes; `undefined` for a folder or what could not be read. */
  readonly size: number | undefined;
  readonly modifiedMs: number | undefined;
};

/** `name` in `folder`. */
export const joined = (folder: string, name: string): string => (folder.endsWith("/") ? folder : `${folder}/`) + name;

/** The folder `path` is in; `/` for `/`. */
export const parentOf = (path: string): string => {
  const trimmed = path.replace(/\/+$/, "");
  const cut = trimmed.lastIndexOf("/");
  return cut <= 0 ? "/" : trimmed.slice(0, cut);
};

export const nameOf = (path: string): string => path.replace(/\/+$/, "").split("/").at(-1) || "/";

/** `path` with the home written as `~`, as the title and the path line show it. */
export const shown = (path: string, home: string): string =>
  path === home ? "~" : path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;

/** A typed path: `~` is the home, and a relative one starts in `from`. */
export const typed = (text: string, home: string, from: string): string => {
  const path = text.trim();
  if (path === "~" || path.startsWith("~/")) {
    return home + path.slice(1);
  }
  return path.startsWith("/") ? path : joined(from, path);
};

/** Whether a dot hides `name`. */
export const isHidden = (name: string): boolean => name.startsWith(".");

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * What a folder shows: folders first, each part by name as people sort it
 * (`2` before `10`), hidden ones only when `hidden`, and only those whose
 * name holds every word of `filter`.
 */
export const listed = (entries: readonly Entry[], hidden: boolean, filter = ""): Entry[] => {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter(
      (entry) => (hidden || !isHidden(entry.name)) && words.every((word) => entry.name.toLowerCase().includes(word)),
    )
    .toSorted((a, b) => Number(b.folder) - Number(a.folder) || collator.compare(a.name, b.name));
};

/** A size as people read it: `0 B`, `12 KB`, `3.4 MB`. */
export const sizeText = (bytes: number): string => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = bytes;
  let unit = 0;
  while (size >= 1000 && unit < units.length - 1) {
    size /= 1000;
    unit += 1;
  }
  return `${unit === 0 || size >= 10 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`;
};

/** The first of `name`, `name 2`, `name 3` … that `taken` lacks. */
export const freeName = (name: string, taken: ReadonlySet<string>): string => {
  if (!taken.has(name)) {
    return name;
  }
  const dot = name.lastIndexOf(".");
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let number = 2;
  while (taken.has(`${stem} ${number}${extension}`)) {
    number += 1;
  }
  return `${stem} ${number}${extension}`;
};

/** Whether `name` can name a file: not empty, no `/`, not `.` or `..`. */
export const isName = (name: string): boolean => name !== "" && !name.includes("/") && name !== "." && name !== "..";

// GIO, as file managers use it: it moves to the freedesktop trash, and copies
// and moves across file systems. `--` ends the options, so a name that starts
// with `-` stays a name.

export const trashArgv = (paths: readonly string[]): string[] => ["gio", "trash", "--", ...paths];

export const renameArgv = (path: string, name: string): string[] => ["gio", "rename", "--", path, name];

/**
 * The commands that copy or move `paths` into `folder`, one each, never over
 * what is there: a name `taken` there gets the next free one, as `a 2.txt`.
 * Moving something into the folder it is in does nothing.
 */
export const pasteArgvs = (
  how: "copy" | "move",
  paths: readonly string[],
  folder: string,
  taken: ReadonlySet<string>,
): string[][] => {
  const names = new Set(taken);
  return paths.flatMap((path) => {
    if (how === "move" && parentOf(path) === parentOf(joined(folder, nameOf(path)))) {
      return [];
    }
    const name = freeName(nameOf(path), names);
    names.add(name);
    return [["gio", how, "--", path, joined(folder, name)]];
  });
};

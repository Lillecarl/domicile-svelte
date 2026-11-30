/**
 * Home files and typed paths as launcher rows. Ported from manganese's
 * file-row.ts and open-command.ts.
 */

/** A found or typed path, split for its row. */
export type FileRow = {
  /** Relative to home, as every system call reads it, or absolute. */
  path: string;
  /** The last segment; empty for home itself. */
  name: string;
  /** The folder it is in, or `undefined` at the top of home. */
  folder: string | undefined;
  isFolder: boolean;
};

/** A path as the host's search gives it: a folder ends in `/`. */
export const fileRow = (found: string): FileRow => {
  const isFolder = found.endsWith("/");
  const path = isFolder ? found.slice(0, -1) : found;
  const cut = path.lastIndexOf("/");
  return {
    path,
    name: path.slice(cut + 1),
    folder: cut === -1 ? undefined : cut === 0 ? "/" : path.slice(0, cut),
    isFolder,
  };
};

/**
 * The path `query` types, or `undefined` when it types none: absolute, or
 * from home with `~`. A trailing `/` marks a folder.
 */
export const typedPath = (query: string): FileRow | undefined => {
  const trimmed = query.trim();
  if (trimmed.startsWith("/")) {
    return trimmed === "/" ? { path: "/", name: "/", folder: undefined, isFolder: true } : fileRow(trimmed);
  }
  if (trimmed === "~" || trimmed === "~/") {
    return { path: "", name: "~", folder: undefined, isFolder: true };
  }
  return trimmed.startsWith("~/") ? fileRow(trimmed.slice(2)) : undefined;
};

/**
 * The argv that opens `path` with its default application. `sh` adds `$HOME`
 * to a relative path, since the page cannot read it. The path goes in as
 * `"$1"`, never into the script, so a file name cannot inject a command.
 */
export const openCommand = (path: string): string[] => [
  "sh",
  "-c",
  'case $1 in /*) exec xdg-open "$1" ;; *) exec xdg-open "$HOME/$1" ;; esac',
  "domicile-launcher",
  path,
];

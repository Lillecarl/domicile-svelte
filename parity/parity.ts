/** The manganese parity file (manganese.toml), and what changed upstream since it was checked. Pure. */

export const STATUSES = ["done", "partial", "todo", "skip", "open"] as const;
export type Status = (typeof STATUSES)[number];

export type Feature = {
  package: string;
  feature: string;
  status: Status;
  ours?: string;
  /** The domicile-svelte issue that tracks porting it. */
  issue?: number;
  notes?: string;
};

export type Parity = {
  source: { repo: string; checkout: string; ref: string; path: string; checked: string; checked_on: string };
  feature: Feature[];
};

/** What is wrong with the file: an unknown status, a skip or partial with no reason, a todo with no issue. */
export const problemsOf = (parity: Parity): string[] =>
  parity.feature.flatMap(({ package: name, feature, status, notes, issue }) => {
    const where = `${name}: ${feature}`;
    if (!(STATUSES as readonly string[]).includes(status)) {
      return [`${where}: unknown status "${status}"`];
    }
    if ((status === "skip" || status === "partial") && (notes ?? "") === "") {
      return [`${where}: a ${status} needs notes`];
    }
    if (status === "todo" && issue === undefined) {
      return [`${where}: a todo needs an issue`];
    }
    return [];
  });

/**
 * The manganese packages, as directories under `path`, from the files at the
 * ref: each directory that holds a package.json, outside node_modules.
 */
export const packagesIn = (files: readonly string[], path: string): string[] =>
  files
    .filter((file) => file.startsWith(`${path}/`) && file.endsWith("/package.json") && !file.includes("node_modules"))
    .map((file) => file.slice(path.length + 1, -"/package.json".length))
    .toSorted();

/** Whether an entry covers the package: the same directory, or a parent of it. */
const covers = (entry: string, name: string) => name === entry || name.startsWith(`${entry}/`);

/** Packages upstream with no entry. */
export const unlisted = (parity: Parity, packages: readonly string[]): string[] =>
  packages.filter((name) => !parity.feature.some((entry) => covers(entry.package, name)));

/** Entries naming no package upstream: renamed or removed there. */
export const stale = (parity: Parity, packages: readonly string[]): string[] => [
  ...new Set(
    parity.feature.map((entry) => entry.package).filter((name) => !packages.some((each) => covers(name, each))),
  ),
];

export type Commit = { hash: string; date: string; subject: string; packages: string[] };

/**
 * Commits from `git log --format=%x00%H%x09%cs%x09%s --name-only`, with the
 * manganese packages each touched.
 */
export const commitsOf = (log: string, path: string, packages: readonly string[]): Commit[] =>
  log
    .split("\0")
    .filter((each) => each.trim() !== "")
    .map((each) => {
      const [head = "", ...files] = each.split("\n").filter((line) => line !== "");
      const [hash = "", date = "", ...subject] = head.split("\t");
      const touched = packages.filter((name) => files.some((file) => file.startsWith(`${path}/${name}/`)));
      return { hash, date, subject: subject.join("\t"), packages: touched };
    });

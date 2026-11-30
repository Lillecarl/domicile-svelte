/**
 * What changed in manganese since manganese.toml was checked, as JSON on
 * stdout: packages with no entry, entries whose package is gone, commits that
 * touched manganese, and changesets added that mention it. Reads the domicile
 * checkout with read-only git commands; fetch it first.
 *
 *   bun run parity [--checkout DIR] [--since REV]
 *
 * --since compares from REV instead of the file's `checked`. Exits 1 when the
 * file has a problem or a package has no entry.
 */
import { homedir } from "node:os";

import { commitsOf, packagesIn, type Parity, problemsOf, stale, unlisted } from "./parity";

const parity = Bun.TOML.parse(await Bun.file(new URL("manganese.toml", import.meta.url)).text()) as Parity;
const { ref, path } = parity.source;

const option = (name: string): string | undefined => {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
};
const checkout = (option("--checkout") ?? parity.source.checkout).replace(/^~/, homedir());
const checked = option("--since") ?? parity.source.checked;

const git = (...args: string[]): string => {
  const run = Bun.spawnSync(["git", "-C", checkout, ...args], { stderr: "pipe" });
  if (run.exitCode !== 0) {
    console.error(`git ${args.join(" ")}: ${run.stderr.toString().trim()}`);
    process.exit(2);
  }
  return run.stdout.toString();
};

const head = git("rev-parse", ref).trim();
const packages = packagesIn(git("ls-tree", "-r", "--name-only", ref, "--", path).split("\n"), path);
const range = `${checked}..${ref}`;
const commits = commitsOf(git("log", "--format=%x00%H%x09%cs%x09%s", "--name-only", range, "--", path), path, packages);
const changesets = git("diff", "--name-only", "--diff-filter=A", checked, ref, "--", ".changeset")
  .split("\n")
  .filter((file) => file.endsWith(".md") && /manganese/i.test(git("show", `${ref}:${file}`)));

const report = {
  checked,
  head,
  problems: problemsOf(parity),
  unlisted: unlisted(parity, packages),
  stale: stale(parity, packages),
  commits,
  changesets,
};
console.log(JSON.stringify(report, null, 2));
process.exit(report.problems.length > 0 || report.unlisted.length > 0 ? 1 : 0);

# Packaging and checks through pynix

## Goal (User, 2026-12-28)

- Tests and checks run with `pynix build`, in the sandbox.
- Lint, format and fix run with `pynix task` (or `pynix run`), which write the working tree.
- Follow Nix and Svelte practice; moving to the latest Svelte release is one command.
- Agents build correctly: one obvious command per job.

## What exists

| thing                                                 | where                                                                                                       | serves?                                                                                                                                                |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| tasks `ds-format`, `ds-check`, `ds-test`, `ds-build*` | `nix/tasks.nix` (`writeShellApplication`: `cd` to the top, `bun install`, then the command)                 | partly: they write the tree, but `pynix task` finds no `tasks.nix` at the root, and nothing is sandboxed                                               |
| `default.nix`                                         | `pkgs ? import <nixpkgs>`                                                                                   | no: impure, depends on the caller's `NIX_PATH`                                                                                                         |
| `shell.nix`                                           | bun + the tasks                                                                                             | yes                                                                                                                                                    |
| lockfile-driven npm fetch                             | domicile `distro/nix/workspace.nix` (`tarballs`, `serveTarballs`, `nodeModules`, `configure`, `bunAsNode`)  | yes: each tarball is fetched against `bun.lock`'s own integrity hash and served on loopback to `bun install --frozen-lockfile`; no second hash to bump |
| bun2nix                                               | domicile `flake.nix` input (2.1.2)                                                                          | not used for the workspace; a generated `bun.nix` is a second file to keep in step                                                                     |
| the forked SDK                                        | `.fork-sdk/sdk.tgz`, gitignored, made by `scripts/fork-sdk` (bash) from `../domicile` at bookmark `octopus` | no: Nix cannot see it. `bun.lock` pins it by sha512 (matches the file today)                                                                           |
| bundles on fp4                                        | copied by hand from `dist/` into croshome `hosts/fp4/`                                                      | works, but a copy can be stale or from a dirty tree                                                                                                    |

none found for: a `checks` output, a Svelte bump command, `flake.lock` pins (searched `*.nix`, `package.json`, AGENTS.md, issues #87 #119 #125 #126).

## Design

1. **Pins and layout**, as the nix-language skill's template.
   - `flake.lock` read by `nix/compat.nix` (flake-compatish).
   - `default.nix` takes `{ inputs ? compat.inputs, system ? builtins.currentSystem, pkgs ? import inputs.nixpkgs { inherit system; config = { }; overlays = [ ]; } }` and only wires.
   - Top-level outputs: `desktop`, `mobile`, `default`, `shell`, `tasks`, `checks` (`pkgs.callPackages ./nix/checks.nix`), `formatter`.
   - `flake.nix` maps them per system: `packages`, `checks`, `devShells.default`, `formatter`. Nothing else.
   - One `bun`, from that `pkgs`, in shell, tasks, checks and packages.
2. **Workspace.** `nix/workspace.nix`, copied from domicile's (header names the revision), made `callPackage`-able (`{ lib, bun, darkhttpd, fetchurl, … }`, no `pkgs`) and taking `root` and `src`.
   - `tarballs` keeps entries whose element 1 is a string (a registry entry); it skips `file:` specs; any other non-workspace shape throws.
   - The manifest fileset adds `.fork-sdk/sdk.tgz`, so `bun install` reads the SDK from the source. No `bunfig.toml` or `patches/` (absent here).
   - Every check and package puts `bunAsNode` in `nativeBuildInputs`: the sandbox has no `/usr/bin/env node`.
3. **SDK.** `.fork-sdk/sdk.tgz` is committed. `pynix task sdk [REF]` (Python) replaces `scripts/fork-sdk`: it packs the domicile checkout at REF, writes the tarball and runs `bun install --force` to refresh the lock hash.
4. **Source.** One filtered source for checks and packages: the repo root minus `node_modules`, `dist`, `.git`, `.jj` and `result*` at any depth. Path-based, not `gitTracked`: it works without `.git` (croshome's input), and a file new in `@` but absent from the git index still reaches the checks.
5. **Packages.** `mobile` and `desktop`: `bun run build:mobile` / `build:desktop` over the source; `$out` holds each workspace's `dist/` at its repo path (`mobile/shell/dist/shell.js`, `mobile/greeter/dist/…`, `shared/terminal/dist/…`, the apps). That layout is what croshome reads later. `default` links both.
   - `svelte.config.js` at the root, named by every `vite.config.ts`: `css: "injected"`, runes for our components, and a `cssHash` of the path inside the repository. The default hashes the absolute path, so the sandbox and a checkout scoped classes differently (measured: 9 of 11 mobile files differed by `svelte-<hash>` only).
6. **Checks.** `nix/checks.nix`, one `mkCheck name command` per check over the source: `test` (`bun test`), `types` (`bun run --filter '*' check`), `lint` (`eslint .`), `format` (`prettier --check .`), `nix-format` (nixfmt `--check` of `*.nix`), plus `mobile` and `desktop`. `pynix build --file . --attr checks` builds all; a failure names its check.
7. **Tasks.** `tasks.nix` at the root is `(import ./. { }).tasks`. Each task `cd`s to `git rev-parse --show-toplevel`, so it acts on the whole tree from any subdirectory, then runs `bun install --frozen-lockfile`.
   - `fmt` (prettier `--write .`, nixfmt `*.nix`; also the `formatter` output), `lint` (eslint, arguments passed through, so `lint --fix`), `check` and `test` (fast, in the tree), `build`, `sdk`.
   - `bump-svelte`: `bun update --latest --recursive` (every workspace's `package.json` names svelte) of svelte, svelte-check, @sveltejs/vite-plugin-svelte, prettier-plugin-svelte, eslint-plugin-svelte and vite (the list is one Nix variable). `prettier-plugin-svelte` stays exactly pinned (98fb6ad pinned it so formatting cannot drift); the task writes the new exact version. Then it prints `bun outdated` for the rest.
   - The `ds-*` names go in the same change.
8. **AGENTS.md.** The line `pynix shell --file '<nixpkgs>' bun` goes. A command table: proof is `pynix build --file . --attr checks`; tree edits are `pynix task fmt|lint --fix`; bun runs only in tasks or `pynix develop --file shell.nix`.
9. **Later, its own change in croshome:** croshome takes domicile-svelte as an input and copies from `mobile`, in place of the hand copies.

## Alternatives

| choice                                                                             | for                                                            | against                                                                                         |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| SDK committed (chosen)                                                             | simple; reviewable by hash; no domicile workspace build in Nix | a 268 KB binary in git per SDK update                                                           |
| SDK built in Nix from a pinned domicile rev, fixed-output with `bun.lock`'s sha512 | no binary in git; provenance                                   | builds domicile's whole bun workspace; needs `bun pm pack` to be byte-reproducible (unmeasured) |
| share domicile's `workspace.nix` through an input                                  | one copy                                                       | pulls an 8.5 GB tree to evaluate one file; the SDK filter and fileset differ anyway             |
| bun2nix `bun.nix`                                                                  | maintained upstream                                            | a generated file to keep in step                                                                |
| fixed-output `bun install` (opencode's `fetchBunDeps`)                             | short                                                          | a hash to bump on every lock change                                                             |
| `gitTracked` source                                                                | exact tree                                                     | throws without `.git`; may miss files jj has not put in the index                               |
| checks as one derivation                                                           | one build                                                      | a failure does not name the tool; no parallelism                                                |

## Tests

Each test is run once against a state where it must fail, before it counts.

- `nodeModules` builds from the committed lock, offline. One changed byte in `sdk.tgz` makes it fail (the integrity guard, shown, not assumed).
- Every check passes on main from the clean source (no `dist/`).
- Planted faults, each in `shared/*/src`, fail exactly their check: a type error → `types`; an unused import → `lint`; bad indentation → `format`; a failing assertion → `test`; a misformatted `.nix` → `nix-format`.
- A new `.svelte` file not yet in the git index, badly formatted, fails `format` (the source sees it).
- `pynix task fmt` run from `mobile/shell` fixes a misformatted file in `shared/`; `pynix task lint --fix` fixes a fixable rule.
- `pynix task bump-svelte`: afterwards `package.json` names npm's latest version of each of the five packages, `prettier-plugin-svelte` exactly, and `pynix build --attr checks` exits 0.
- `mobile`'s `$out` equals the `dist/` trees `bun run build:mobile` writes on the same tree (recursive compare), and a second build with `--rebuild` is identical.

## Review findings

Two fresh reviews, 2026-12-28. All findings accepted and folded into the steps above.

Faults:

| #   | finding                                                                                    | where it went                                |
| --- | ------------------------------------------------------------------------------------------ | -------------------------------------------- |
| F1  | Parse throws on the SDK entry (`[spec, {deps}, sha]`)                                      | step 2: string filter, throw on other shapes |
| F2  | `nodeModules` cannot see the tarball; fileset names absent `bunfig.toml`, `patches/`       | step 2                                       |
| F3  | Integrity refusal untested; `scripts/fork-sdk` says bun caches local tarballs by lock hash | Tests: changed byte must fail                |
| F4  | Source fileset unspecified; `gitTracked` throws without `.git`, may miss new jj files      | step 4                                       |
| F5  | bump cannot reach latest: `^` ranges, exact `prettier-plugin-svelte`                       | step 7                                       |
| F6  | bump test accepted both outcomes                                                           | Tests                                        |
| F7  | byte compare covered only `shell.js`                                                       | step 5, Tests                                |
| F8  | tasks run in the caller's directory                                                        | step 7                                       |
| F9  | `bunAsNode` not named                                                                      | step 2                                       |
| F10 | planted faults could land in ignored paths                                                 | Tests: `shared/*/src`                        |
| F11 | layout departs from the skill (files take `pkgs`, `packages.*`)                            | steps 1, 2                                   |

Simplicity:

| #   | finding                                                                | where it went       |
| --- | ---------------------------------------------------------------------- | ------------------- |
| S1  | fixed `root`, absent files in the copy                                 | step 2              |
| S2  | SDK: skip `file:` and read it from the source, simpler than placing it | step 2              |
| S3  | copy, not share                                                        | Alternatives        |
| S4  | no generic bun fetcher in nixpkgs                                      | Alternatives        |
| S5  | bun version unstated                                                   | step 1              |
| S6  | plant a changed `sdk.tgz`                                              | Tests               |
| S7  | one `mkCheck`; checks also hold packages and nixfmt                    | step 6              |
| S8  | `callPackages`; flake maps checks, devShells, formatter                | step 1              |
| S9  | formatter is the `fmt` task, prettier from the lock                    | step 7              |
| S10 | `tasks.nix` must not pin a second nixpkgs                              | step 7              |
| S11 | no `ds-*` aliases                                                      | step 7              |
| S12 | `bun update --latest`                                                  | step 7              |
| S13 | keep packages: the compare and checks use them                         | step 5              |
| S14 | replace the AGENTS.md bun line                                         | step 8              |
| S15 | checks may need `dist/`, a display or D-Bus                            | Tests: clean source |

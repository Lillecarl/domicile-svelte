# HS: house style, tooling, parity

### HS-01 Files and packages

tags: layout, package, index

- Packages under `shared/`, `desktop/`, `mobile/`, `extensions/`; each exports
  source through `src/index.ts` (`"svelte"` and `"default"` conditions), and
  components as `export { default as X } from "./X.svelte"`.
- Every component starts with an HTML comment saying what it is and how it
  behaves for the user.
- Tests sit beside their module: `src/x.test.ts` for `src/x.ts`.

### HS-02 Names

tags: naming

- No abbreviations beyond unit suffixes: `SAVE_MS`, `toastMs`.
- Constants UPPER_SNAKE, local to their file.
- Helpers: `followX` (effects that follow the desktop), `provideX`/`useX`
  (context), nouns for factories (`watch`, `listen`).
- Pure state: see ST-01, ST-02.
- US spelling (`canceled`).

### HS-03 Comments

tags: comments

- Present tense, a fact about behaviour from the user's or the desktop's side:
  "None show while locked, and what arrives then is only in the history."
- A comment above an effect says why it is an effect or when it runs, not what
  the code does.
- Every exported function, prop and type field: one `/** */` line.
- No history ("used to", "now", "no longer").

### HS-04 TypeScript

tags: typescript, tsconfig

- `strict`, `verbatimModuleSyntax`: type imports as `import { type X }` or
  `import type`. Not set: `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes` — so `arr[i]` types as `T`; check bounds.
- In `<script lang="ts">` only type-level TypeScript: no `enum`, no
  constructor parameter properties.
- An element ref: `let el = $state<HTMLElement | null>()` when anything reacts
  to it; a plain `let` otherwise.

### HS-05 Formatting and checks

tags: prettier, svelte-check, bun

- Prettier 3, printWidth 120, `prettier-plugin-svelte`. Imports: external
  group, blank line, local group.
- Root `bun run check` = prettier on the tree + `svelte-check` in every
  package. 0 errors and 0 warnings is the bar; a `svelte-ignore` needs a
  reason the reader can see.
- Tests: `bun test` at the root. Bun does not compile runes: a test that
  imports a `.svelte.ts` file works only when the code it runs uses no rune
  (SvelteMap is fine). Put logic under test in plain `.ts`.

### HS-06 The SDK tarball

tags: sdk, fork-sdk

`@domicile-desktop/sdk` resolves to `.fork-sdk/sdk.tgz`, which is gitignored.
A new workspace needs it before `bun install`: `scripts/fork-sdk` builds it,
or copy it from another checkout of this repository.

### HS-07 Parity with manganese

tags: parity, manganese

`parity/manganese.toml` maps each feature of domicile's reference shell
(manganese) to a package here, with a status. `bun run parity` lists upstream
commits since `source.checked` and exits 1 when an upstream package has no
entry. It reads a domicile checkout, not this code, so a failure there is
upstream news, not a broken change. Workflow: `parity/README.md`.

### HS-08 Commits

tags: commit

Subjects are lowercase `scope: what changed`, scope = the package or area
(`windows`, `bar-tray`, `skills`). One concern per commit.

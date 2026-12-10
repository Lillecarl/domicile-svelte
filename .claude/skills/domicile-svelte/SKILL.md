---
name: domicile-svelte
description: House rules for Svelte 5 in this repository, a client-only Wayland desktop shell (no SvelteKit, no SSR). Load before writing, editing or reviewing any .svelte, .svelte.ts or pure state module here, together with svelte-core-bestpractices; where they differ, this skill wins. Covers the one-value pure-state pattern, effect timing, desktop SDK state, helper classes, component APIs, persistence, tests and checks.
---

# Svelte in domicile-svelte

Svelte 5.59.1, runes mode, client only. Every component runs in the desktop's
shell page; state comes from desktop events through `@domicile-desktop/sdk`.

Load `svelte-core-bestpractices` (next to this skill) too. This skill only adds
and overrides. Overrides:

- Writing state in an effect: allowed in two places only, the reducer that
  folds a desktop report into the one value (ST-03) and the flush of owed
  desktop calls (ST-05). Never to derive a value.
- `class:` directives are house style (100+ uses, no class arrays). Keep them.
- Context: `provideX`/`useX` pairs (DK-05). Module singletons are fine on the
  client when they hold no effects (DK-07).

## Rules that decide most reviews

1. Logic lives in plain `.ts` modules as pure `(state, …) => state` functions
   with a sibling `*.test.ts`. A component holds one `$state.raw` value of that
   state and applies actions to it. → `references/state.md`
2. `$derived` for anything computed. `$effect` only to talk to the desktop, the
   DOM or storage, or to reduce a desktop report into the one value.
3. An effect that writes what it reads reads it through `untrack`, and says in
   a comment why it is an effect. → `references/reactivity.md` RX-05
4. `$effect.pre` only when the write must reach the DOM in the same update; the
   comment says so. Its first run happens before `bind:this` is set.
5. Desktop values enter through `watch`, `listen` or a `follow…` helper, never
   a hand-written `addEventListener`/`on` in a component. → `references/desktop.md`
6. Desktop calls return `Result`: `.match({ Ok, Err })`, log `Err` with
   `console.error("[package] what", error)`. Never `throw` across the SDK.
7. Bun runs the tests and does not compile runes. Nothing with a rune is unit
   tested; move the logic out until it is plain TypeScript.
8. Comments: present tense, the reason or the desktop fact, never the history.
   Every export, prop and type field has a `/** */` line.

## Checks before a commit

From the repository root, through `pynix shell --file '<nixpkgs>' bun --command sh -c '…'`:

| Command                             | Proves                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------- |
| `bun x prettier --write <paths>`    | formatting (printWidth 120)                                                 |
| `bun run check`                     | prettier on everything + svelte-check in every package, 0 errors 0 warnings |
| `bun test`                          | every `*.test.ts`                                                           |
| `bun run --cwd desktop/shell build` | the desktop shell bundles (`dist/shell.js`)                                 |
| `bun run --cwd mobile/shell build`  | the phone shell bundles (`dist/shell.js`)                                   |

A change to behaviour on the desk is proven only on the desk:
`domicile load-shell <checkout>/desktop/shell/dist/shell.js`, exercise it,
then load the previous shell back (`domicile which-shell` names it first).

A change to `mobile/` is proven on the phone (FP4 over ADB), never by a system
deploy. `P=~/Code/croshome/hosts/fp4/touch/phone.py`:

1. `bun run --cwd mobile/shell build` in this workspace, never into another
   checkout's `dist`.
2. `adb shell 'mkdir -p /tmp/agent-shell'`, `adb push mobile/shell/dist/shell.js /tmp/agent-shell/shell.js`,
   `adb shell 'chmod 644 /tmp/agent-shell/shell.js'`.
3. `agent-python $P domicile load-shell /tmp/agent-shell/shell.js`.
   `agent-python $P domicile status` shows shell, lock and screen.
4. Drive with `agent-python $P tap X Y NAME | swipe X1 Y1 X2 Y2 NAME | press X Y SECONDS NAME | key power|up|down`;
   coordinates are CSS px (panel px / 2.5; the nav bar is at y≈913, Back x≈60,
   Home 216, Recents 360). NAME writes `NAME.png` in the working directory.
   Unlock: `agent-python ~/Code/croshome/hosts/fp4/touch/unlock.py`.
   - Screenshots fail while the screen is off: press `key power` first.
   - A shot right after a load or an open can be a stale frame; take it again,
     or check `domicile list-windows --json`.
5. load-shell does not persist; a login or reboot restores the installed shell.
   `ps` on the phone shows its store path for an explicit restore.

Never on the phone: `nix copy`/switch, `nix store gc`, calls or texts except to
User's own number, User's Bitwarden or Spotify. Never overwrite
`croshome/hosts/fp4/domicile-shell.js`.

## References

| File                                                 | Prefix | Covers                                                                                 |
| ---------------------------------------------------- | ------ | -------------------------------------------------------------------------------------- |
| [references/state.md](references/state.md)           | ST     | the one-value pattern: pure modules, naming, reducer effects, owed side effects, tests |
| [references/reactivity.md](references/reactivity.md) | RX     | write/read timing, deriveds, effects, `untrack`, `bind:this`, errors that bite         |
| [references/desktop.md](references/desktop.md)       | DK     | SDK state, helper classes, context, component API, persistence                         |
| [references/house.md](references/house.md)           | HS     | naming, comments, props, tooling, parity                                               |

Find an entry: `grep -n '^### ' .claude/skills/domicile-svelte/references/*.md`.

Svelte facts cite `svelte@5.59.1` paths relative to `github.com/sveltejs/svelte`
(`documentation/docs/…`, `packages/svelte/src/…`); house facts cite this
repository. Refresh both when Svelte's minor version moves.

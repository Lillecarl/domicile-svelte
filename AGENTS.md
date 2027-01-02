# domicile-svelte

Svelte 5 shells for Domicile: `desktop/` (shell, greeter), `mobile/` (shell, greeter, apps), `shared/<pkg>/` (bar items, panels, libraries).

## Checks

Design: `docs/design/nix-packaging.md`. Nixpkgs comes from `flake.lock`; never `<nixpkgs>`.

| job                                                                              | command                                                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| proof before landing (sandboxed: test, types, lint, format, nix-format, bundles) | `pynix build --file . --attr checks`                                |
| one check                                                                        | `pynix build --file . --attr checks.types`                          |
| format the tree                                                                  | `pynix task fmt`                                                    |
| lint, fix                                                                        | `pynix task lint [--fix]`                                           |
| fast loop in the tree                                                            | `pynix task test [ARGS]`, `pynix task check`                        |
| bundles into each `dist/`                                                        | `pynix task build`; sandboxed: `pynix build --file . --attr mobile` |
| latest Svelte and tooling                                                        | `pynix task bump-svelte`, then the checks                           |
| SDK from `../domicile`                                                           | `pynix task sdk [REF]`                                              |
| anything else with bun                                                           | `pynix develop --file shell.nix -- bun …`                           |

- Logic lives in plain `.ts` next to a `.test.ts`; components stay thin.
- A component's behaviour gets a `X.svelte.test.ts`: `mount` into happy-dom, change `$state` props, `flushSync`, read the DOM (`shared/bar-network/src/Details.svelte.test.ts`). `scripts/test/svelte.ts` compiles `.svelte` and rune files; `bun run test` adds the `browser` condition, so a bare `bun test` fails there.
- A new `workspace:*` dependency needs `bun install` (updates `bun.lock`).

## Desk checks

Nested desks (`scripts/screens-probe.py SHELL --hold N` prints a socket for `DOMICILE_SOCK`); never the user's.

- `scripts/overview-probe.py`, `scripts/screens-probe.py`: end states.
- `scripts/find-window-probe.py [--traces DIR]`: Meta+Tab into each kind of place; end state plus `trace.py` checks per case. Template for a new interaction probe: wrap each case in `traced()`, fail on any check.
- `scripts/reload-probe.py`: windows on three screens, shell reloaded; each must stay on its screen. Result carries the saved session.
- `scripts/trace.py record OUT [--screen NAME] -- STEP...`: motion. Per-frame tile boxes, clips, targets and events into `OUT/trace.duckdb`, timed screenshots and `OUT/sheet.png`. `check` flags spill onto other screens, late frames, reversals, visible jumps, active/bounds flaps, resize/bounds storms, wrong end boxes; `sql` for the rest. A change to animation or placement gets a recording before and after.
- Window-management or session change: overview, find-window, screens and reload probes pass before landing.
- Phone shell, Single or layers change: `scripts/phone-probe.py mobile/shell/dist/shell.js` passes before landing; it also catches a shell that throws on load, which unit tests miss.
- Window-management invariants live in the core, not in callers: keyboard handoffs go through `strip.owed` (paid via `payable`, last handoff wins); a tile appearing eases along `Settling`'s `along` leaders. Never focus or animate around them.
- A shell surface (panel, menu, dialog, launcher) takes the keys with `useKeyboard()`: `{@attach keyboard.take}` / `keyboard.focusing(fn)` / `keyboard.claim(focus)`; unmounting gives them back. Elements inside a shell-drawn window use `keyboard.inWindow`. No `focusShell`/`windows.focus` elsewhere and no `onclose={() => layout.refocus()}` wiring: `keyboard-owners.test.ts` holds the allowlist.
- An app's `main` and demo mount through `mountApp` (@domicile-svelte/svelte): it keeps a focused field's `form` or `[data-keyboard-group]` above the on-screen keyboard (#88). No per-form keyboard code.
- A popup over the phone's windows takes Back while mounted: `{@attach useBack()?.covering(close)}`; BarPanel and Modal do already (#91).
- State that must outlive a component's mount (a hold a switch took; one value shared by each screen's bar item) is a `retainable(make)` read with `useRetained`: one per shell, its effects in the shell's scope. Never a component's own `$state` with an effect that takes a system resource: a closing shade or a second bar drops or doubles it (#50).
- A tile's box comes from `placementOf`/`tileOf` in Scrolling; never pick between `boxes`, `parkedBoxes` and `afloat.box` by hand.
- A layout is policy only. What every layout needs (windows by key, own windows, paying `Owed`, close, listing, previews) is `WindowHost` (window-host.svelte.ts); what each window shows is `Windows.svelte`, wrapped by the layout's `tile` snippet. A new layout reuses both and imports nothing from strip.ts (#84).
- Two layouts: Scrolling (desktop strip, strip.ts) and Single (phone, single.ts: one shown window). Single's rule: a focus report never changes the shown window; only `show`, a window the user opened, the shown window closing, or the app in front asking for another window of its own process (`requested`) does. A layout implements `CoreLayout` (manager.ts); strip actions are optional `StripLayout`.
- In a component, declare everything a `$effect.pre`'s first run reads (sessions, hosts' ports) before that effect: it can run at once (TDZ crash otherwise).
- A refactor keeps these rules too: a value another object owns is written through its setter (`bind:this={() => get, (v) => set}`), never through a prop's fields.
- Timers come from `shared/svelte/src/timers.ts`: `useTimers()` in a component (`.after`, `.every`, `.sleep`, `.slot()` for a restartable one), a `Timers` passed into a store, `$effect(() => after(ms, fn))` for an effect. No raw `setTimeout`/`setInterval`: `timer-owners.test.ts`.
- A swallowed error needs a reason: an expected failure (parse fallback) says why in a line; anything else logs through `failed("[pkg] what failed")` or `describe(error)` from @domicile-svelte/svelte; failure-owners.test.ts refuses a raw `console.*(…, error)` handler.
- Every `<webview>`/`<app>` is made by `makeWebview` or marked with `{@attach marksMoving(…)}` (shared/svelte/src/embed.ts): while a view moves it carries `resizing`, or the engine holds the shell's frame for the page; embed-owners.test.ts enforces it.

## VM tests

A whole desk in a QEMU guest: greetd, Domicile, a touchscreen, native apps. `nix/vm-tests.nix`, on vivarium (its skill has the run and probe commands).

| job                          | command                                                                    |
| ---------------------------- | -------------------------------------------------------------------------- |
| verdict, sandboxed           | `pynix build --file . --attr vmTests.phone`                                |
| pause at the first failure   | `vivarium run vmTests.phone --out DIR --break-on-failure --until-pause`    |
| the desktop shell            | `pynix build --file . --attr vmTests.desktop`                              |
| Domicile's polkit lock rules | `pynix build --file . --attr vmTests.lock-rules`                           |
| the same on the host's GPU   | `vivarium run vmTests.phone-gpu --out DIR` (by hand; no sandbox has a GPU) |
| a phone to work with         | `vivarium up vmTests.phone --name phone`                                   |
| a phase edited while it runs | `vivarium ctl --out DIR inject tests/vm/phone.py --reload ./tests/vm/lib`  |

- Not in `checks`: it needs Domicile's engine of the locked revision, a rented Chromium build when no store has it.
- A Domicile commit that is not pushed: `DOMICILE_SVELTE_DOMICILE=~/Code/domicile DOMICILE_SVELTE_DOMICILE_REV=<full commit> vivarium run …`. Prove the octopus this way before a push of it.
- Once Domicile is built, `vmTests.phone` takes about 25 minutes, `vmTests.desktop` 1. Slowest: `second_call` and `sim`, over 2 minutes each. `--only PHASE` runs a phase and those it comes after.
- No phase is known to be flaky, and a failed one is not rerun to pass: each was a race in the test or a bug. What to wait for: `lock_notices`, the dark screen; `desktop_reader`, Orca's `SetKeyGrabs`, not its greeting. Seen twice, cause unknown: the first Meta+D about 2 s after start opens nothing (#170).
- A phone test uses `domicile_phone.Phone` (`tests/vm/lib`), one awaited call a line: `open_app` (returns the `App`: `tap`, `show`, `close`), `home`, `recents`, `open_shade`, `close_shade`, `type_text`, `press`, `shows`, `lock`, `turn`, `auto_rotate`, `close_all`. Each action but `close_shade`, `type_text`, `press` and `shows` first wakes and unlocks the phone and shuts the shade.
  - An action touches once a step and waits for the result with evidence. Never add a retry: a touch that does nothing is a bug to report.
  - `open_app` waits for a focused window whose title is the app's name in the drawer. `android=True` picks the Android app of that name, `find=` says where the app's own elements are (a name to a box in the window's pixels), for `App.tap`.
  - A new action comes with the test that uses it.
  - A locked desk answers only `Desk.status()`: no `state`, `find`, `js` or `domicile screenshot`. `Phone` finds the PIN pad by the shape of its keys, and `locked_lines()` reads what is above it. No unlock on `phone-gpu`: nothing takes a picture of a locked desk there.
- The world around the phone is faked on the guest's buses: `nix/vm/fakes.nix` (modem, Wi-Fi, NFC, battery, feedbackd, a captive portal), `nix/vm/sound.nix` (speaker, microphone). A phase says what happens there with `domicile_fakes`: `Modem`, `Air`, `Reader`, `Power`, `Feedback`, `Sound`.
  - A fake answers as the real service does: order, states, object paths. Read the service's source before calling a difference a shell bug, and before writing the fake.
- A desktop test aims with `vm.screen.click(*at)`, the absolute pointer: one call. `vm.mouse`, the relative one, only where that kind of mouse is the point: Domicile handles the two in different code, and `vmTests.desktop` presses a button with each. The guest's flat `accel_profile` makes a distance as many pixels.
- Below it, `domicile_desk.Desk` in a phase or `ctl exec`, for the desktop, the lock screen and what `Phone` lacks (`phone.desk`): `find`/`wait` give an element by role and accessible name, in the pixels `vm.touch` takes; `js`, `cdp`, `state`, `run` read the shell, any window's page and the CLI. Input is always `vm.touch`, never a DevTools event.
- A shell that calls a new SDK method needs the `domicile` input at that revision or later: the SDK's layer is compiled into the engine.
- `Desk.accessible("where")` runs axe-core in the shell's page and fails on a serious fault. A new screen or panel gets a call in `phone_access.py`; `desktop_access.py` opens every panel of the bar by itself.
- `Desk.text_fits("where")` fails on text that the text size setting does not reach, or that is cut, crowded or over other text. A new screen gets a call in `text_size.py`, with the largest text on; `desktop_text.py` opens every panel by itself.
- `vmTests.lib.desk` is the guest module, for a test in another repository. Phone or desktop is `vivarium.display` and `testDesk.settings`.
- Pictures for an agent: `vm.screen.shot(name, max_edge=1000)`; its `.tap(x, y)` takes the picture's own coordinates.

## Svelte 5

- Runes only: `$state.raw` for anything only reassigned (arrays, maps, records), `$state` only where code mutates in place, `$derived`, `$props`, `$effect`. No `export let`, `$:`, `on:event`, `<slot>`, `createEventDispatcher`.
- Events as attributes (`onclick`); callbacks as props; content as snippets (`{#snippet}`, `{@render}`).
- Follow svelte.dev/docs/svelte/best-practices (no SSR here: skip its SSR advice). Audit and open work: #126.
- Computed values: `$derived`, never an `$effect` that writes `$state`. A value reset when its source changes, or an optimistic value the host later confirms: writable `$derived` (assign it; it resets on change). A fold over the previous value: in the SDK callback (`listen`/`watch`), not an effect.
- `$effect` only for side effects (D-Bus, timers, DOM); return its cleanup. `untrack` is a last resort, not the fix for an effect that writes what it reads.
- DOM or library setup on an element, focus on mount: `{@attach}`, not `bind:this` + `$effect` or `onMount`.
- window/document listeners: `<svelte:window>`/`<svelte:document>` for one the component always has; `on()` from `svelte/events` (it returns the removal) for one an effect sets up with other work, or a passive, conditional or custom one. No `addEventListener` on them in an effect.
- Context: `createContext` (export its `[get, set]` from the `.svelte.ts`); one that may be missing: `optionalContext()` (@domicile-svelte/svelte), whose `use` gives `undefined`. No new `setContext(key)`/`getContext(key)`.
- A ticking value reads `now()`/`minutes()` (`@domicile-svelte/svelte`), not an effect that sets `now`.
- Declaration tags `{const x = $derived(…)}`, not `{@const}`. Classes: object/array form, not `class:`.
- Never mutate a prop. Two-way only through `$bindable`, and only when the parent owns the value.
- Every `{#each}` is keyed by a stable id, never the index.
- `SvelteMap`/`SvelteSet`/`SvelteDate` only where a template or `$derived` reads the collection itself. Bookkeeping inside an effect (what was told, asked, timed) stays a plain `Map`/`Set`: a reactive one makes the effect depend on its own writes. ESLint's `prefer-svelte-reactivity` is off for this reason.
- A store method an effect may call that updates `$state` from itself (`n += 1`, `push`) writes inside `untrack`: the read makes the caller depend on its own write, and Svelte stops the loop with `effect_update_depth_exceeded` (stand-in.svelte.ts `take`). Headless probes catch it only by failing on `Uncaught` in the desk log, as greeter-probe.py does.
- System watches: `listen(...)`; D-Bus watches that must survive the lock go through `acrossLocks` (`@domicile-svelte/svelte`). A locked desk refuses all but the lock screen readouts, which domicile compiles in (`platform/core/host/src/lock_screen_readouts.rs`), and what a polkit rule allows: `programs.domicile.lockRules`, domicile's `docs/LOCK.md`. A new D-Bus call or match is a rule in `mobile/shell/lock.rules` (ES5) with a row in `lock-rules.test.ts`, no engine change. Read the service's code for the method first: allow only what reaches nothing a locked phone can't already do; match `signature` too (none is `""`). Never dialing, sending texts, the owner's number or starting a recording. The rule, the service and the shell that calls it ship in one build; the phone's configuration holds a copy of the file.
- No `{@html}`.

## HTML

- Semantic elements: `<button>` acts, `<a href>` navigates, `<ul>/<li>` lists, `<meter>`/`<progress>` levels, `<dialog>` modals, `<h2>` panel sections, `<label>` for every input.
- Every control has an accessible name: visible text, or `aria-label` on the control itself. A `title` drawn by a tooltip action is not a name.
- `aria-label` only on an element with a role that takes a name. A bare `<span>`/`<div>` with `aria-label` is announced as nothing. An icon that carries meaning is `<span role="img" aria-label="…">`; a decorative one is `aria-hidden="true"`.
- A button that opens a panel has `aria-expanded`; a toggle has `aria-pressed` or is a checkbox.
- No `display: contents` on `li`, `tr`, `button` or anything with a role: it drops them from the accessibility tree. Use `grid-template-columns: subgrid`.
- Everything clickable is reachable and operable by keyboard. Fix a `svelte-ignore a11y_*` instead of adding one; an ignore needs a reason on the same line.

## CSS

Shared and coherent, phone and desktop alike: a new component gets the house look and the user's preferences for free, from the theme. A component's own px size, colour or copy of a shared look is the exception and needs a reason at the site.

- Component-scoped `<style>`. Colors and fonts from theme variables only (`--ui-*`, `--palette-*`); no hex in components. Check a variable exists before using it: an unknown `var()` silently falls back.
- Text that matters less is `--ui-muted-foreground`, never `--palette-gray` or `opacity`: those do not read in most schemes. Faint is for disabled controls and what is not text.
- No `outline: none` without a `:focus-visible` style in its place. No `!important`.
- Motion respects `prefers-reduced-motion`.
- Sizes in `rem`/`em` or theme variables; layout with grid/flex, logical properties (`inline`, `block`).
- Text, icon, press-target and list-row sizes come from the theme's size tokens (`--ui-text`, `--ui-text-small`, `--ui-icon`, `--ui-target`, `--ui-row`, in `shared/theme/src/Root.svelte`), never a component's own px. The phone renders `<Root touch />`, which sets touch sizes: a component on the tokens fits phone and desktop with no `touch` rule of its own. A control drawn smaller than `--ui-target` (an icon button, a pill) takes the `hit` class: its press area grows to the target, its look stays.
- Text grows to 1.5 times its size with the text size setting (`--ui-text-scale`). A box around text has no fixed size, or multiplies it by the factor; text in a box that must stay as it is (a key, the status bar) takes the `fixed-text` class.
- A look two components share belongs to the theme (`Root.svelte`, `Switch.svelte`, `Slider.svelte`, `Modal.svelte`); `root-rules.test.ts` holds each to one owner. A second copy of a look moves into the theme first; a missing token is added to `Root.svelte`, not written as a literal.
- Reuse the theme's controls (`Switch`, `Slider`, `Modal`, `role="tooltip"`) before writing one.

## Glyphs

Nerd Font glyphs by name: `import { mdBattery } from "@domicile-svelte/theme/glyphs"`. Never a `"\u{f…}"` literal. Names: https://www.nerdfonts.com/cheat-sheet. `shared/theme/scripts/glyphs.ts` regenerates `glyphs.ts` from that release's `glyphnames.json`.

## Commits

jj via `pyjj`. One concern per commit; subject plus body; trailer `Assisted-By: <model>`.

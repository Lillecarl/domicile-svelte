# DK: the desktop, helpers, component APIs, persistence

### DK-01 The desktop object

tags: useDomicile, context, mountShell

`mountShell(root)` puts the desktop in context; `useDomicile()` reads it
during component init and throws outside a shell (`shared/svelte/src/desktop.ts`).
Destructure the parts at the top: `const { browser, windows } = useDomicile();`.
Pass the whole object (`domicile`) to helpers that need several parts.

### DK-02 SDK values: `watch`

tags: watch, createSubscriber, event

`watch(source, event, read)` (`shared/svelte/src/watch.svelte.ts`) turns an
SDK property plus its change event into `{ current }`. The listener exists
only while something reactive reads `current` (RX-09).

```ts
const list = watch(windows, "change", () => windows.list);
const focused = watch(windows, "focuschange", () => windows.focused);
```

Never call `source.on(...)` in a component effect for this.

### DK-03 Streams: `listen`

tags: listen, fromListening, stream

A system library with a `watch(onValue)` shape: `listen(sound.watch)`. A
desktop call that answers with a stream:
`listen(fromListening(() => session.idleHolds(), "what holds the desk awake"))`
(`shared/svelte/src/listen.svelte.ts`). A failure is logged and the value
stays at the last one heard; `current` is `undefined` before the first.
Time: `now(ms)`, `minutes()` (`now.svelte.ts`).

### DK-04 Results, errors, logs

tags: Result, error, console

SDK calls return `@cprussin/option-result` values. Handle them with
`.match({ Ok, Err })`; log the error as `console.error("[package] what", error)`
and leave the UI in a usable state. Pending and failed requests by key:
`Requests` (`shared/svelte/src/requests.svelte.ts`).

### DK-05 Context

tags: context, provide, use

A shared service per subtree is a `provideX(value)`/`useX()` pair in the
module that defines it; `provideX` returns the value
(`const browsing = provideHistory(new BrowsingHistory(files, lock))`). The
existing pairs use a module-private `Symbol` with `setContext`/`getContext`.
New pairs may use `createContext` inside; keep the `provideX`/`useX` names.

### DK-06 Helper classes and `follow…` functions

tags: .svelte.ts, class, host, effect

- Shape: `new X(host, domicile)` or `followX(host, domicile)`. `host` is an
  object of getters and callbacks with a named `XHost` type
  (`let-go.svelte.ts`, `window-states.svelte.ts`). Narrow SDK types where it
  helps tests: `Pick<Files, "readText" | "write">`.
- Reactive fields are private: `#x = $state.raw<T>()`, `readonly #m = new SvelteMap()`.
  Expose reads as getters or plain public `$state` fields read-only by
  convention.
- Methods are arrow-function fields, so they can be passed as callbacks.
- A helper that creates effects is built during component init (RX-07) and
  documents it.
- Keep the decisions in a pure module the helper calls (ST-07); the helper
  only wires desktop, DOM and storage.

### DK-07 Module singletons

tags: module, singleton

A module-level instance (`export const trayPins = new TrayPins()`) is fine on
the client while it creates no effects. With effects it needs `$effect.root`.
With `$derived` fields, create it at module level, not inside a component
(RX-03).

### DK-08 A component's imperative API

tags: export, bind:this, controller

A parent drives a child through exported functions:

```svelte
<!-- Scrolling.svelte -->
<script lang="ts">
  /** Bring `key` back, parked or not, and give it the keyboard. */
  export const show = (key: string) => act(S.show, key);
</script>

<!-- Desktop.svelte -->
let layout = $state<ReturnType<typeof Scrolling>>();
<Scrolling bind:this={layout} … />
layout?.show(key);
```

- Each export has a one-line doc comment; keep names and signatures stable,
  since `desktop/` and `mobile/` both call them.
- Types the parent needs go in `<script lang="ts" module>` and are exported
  from there (`Listed`, `OwnWindow`).

### DK-09 Props

tags: $props, callback, snippet

- `const { a = default, onclose }: { /** … */ a?: T; onclose?: () => void } = $props();`
  inline type, a doc comment per prop. `let` only for `$bindable` props.
- Callback props are lowercase `on<verb>`: `onclose`, `onfocus`, `onshow`.
- Markup slots are `Snippet` props; parameterised ones are
  `Snippet<[Args]>` (`drawOwn` in Scrolling).
- Use `{@attach}` for DOM behaviour (`tip` in `shared/bar/src/tip.svelte.ts`);
  no `use:` actions.

### DK-10 Persistence

tags: storage, localStorage, state file, session

- State that must survive a crash or restart (sessions, history, bookmarks):
  a file under `~/.local/state/domicile-svelte/` through `readState` and
  `stateWriter` (`shared/windows/src/session-file.ts`). The engine flushes
  `localStorage` about once a minute, so a crash loses its last changes.
  Writers wait for unlock and debounce (`SAVE_MS`).
- Small UI preferences: `localStorage`, read once into the start value, written
  back by one effect per field (ST-03). New keys: `<package>.<name>`. Never
  rename an existing key; that drops the user's setting.

### DK-11 Windows and pages

tags: windows, browser, key

A native window's key is its `appId`; a browser window's is
`browser:<id>` (`keyOf` in Scrolling). Keep that format in any state that
outlives a reload: the session file stores it.

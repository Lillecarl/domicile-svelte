# ST: one value, pure actions

The pattern for any component or helper whose state one change touches in
several places. Landed in `shared/windows` (`strip.ts`, `Scrolling.svelte`),
`shared/bar-notifications` (`bell.ts`), `shared/screen-keyboard` (`board.ts`),
`shared/launcher` (`launch.ts`), `shared/bar-tray` (`pinning.ts`,
`pins.svelte.ts`), `mobile/shell` (`layers.ts`, `power.ts`).

Candidates still on separate `$state` fields with effects writing each other:
`desktop/shell/src/Desktop.svelte`,
`shared/files/src/Files.svelte`, `shared/lock/src/Lock.svelte`,
`mobile/apps/phone/src/dialer.svelte.ts`. Convert one when you change it for
another reason and the change touches two or more of its fields.

The measure is fields written from several places, and previous values kept in
plain `let`s; not the effect count. Phone.svelte kept 23 effects after its
conversion, each owning one thing.

### ST-01 The pure module

tags: module, naming, test

- Plain `.ts`, named for the noun it holds: `bell.ts`, `board.ts`. If a
  `.svelte.ts` already has that base name, pick another noun (`pinning.ts`
  beside `pins.svelte.ts`): two files `x.ts` and `x.svelte.ts` resolve
  ambiguously as `./x`.
- Exports: the state type (`Bell`), the start value (`initialBell(stored)` or a
  constant `initialBoard`), actions, queries.
- Header comment: what the value holds. Every type field has a `/** */` line.
- No Svelte import, no SDK call, no clock, no storage. Time, desktop lists and
  settings come in as arguments (an `Env` or a `Report` value).
- Sibling `bell.test.ts` with `bun:test`; fixture builders taking
  `Partial<T>` overrides, local to the file.

### ST-02 Actions and queries

tags: naming, immutability

- Action: `(state, …args) => state`, named for the state it returns, past
  participle or adjective: `reported`, `hidden`, `shut`, `toggled`, `typed`,
  `moved`, `pinnedAs`, `pausedAs`. Not `hide`, not `setX`.
- Return the same object when nothing changes. `$state.raw` compares with
  `===`, so an unchanged return wakes nothing (RX-02).
- An action that also yields a result returns a tuple:
  `typed(board, key): [commit: string, after: Board]`.
- Query: `xOf(state, …)` (`rowsOf`, `labelOf`, `shownOf`); predicate: plain
  adjective (`pinned`).
- Arrays and maps in the state are `readonly` and replaced, never mutated.

### ST-03 The component holds one value

tags: component, $state.raw, $derived, effect, untrack

```svelte
<script lang="ts">
  import { untrack } from "svelte";
  import { hidden, initialBell, reported } from "./bell";

  const { notifications, session } = useDomicile();
  const list = watch(notifications, "change", () => notifications.list);
  const locked = watch(session, "lockchange", () => session.locked);

  let bell = $state.raw(initialBell({ seen: Number(localStorage.getItem(SEEN) ?? 0) }));
  const { toasts, seen } = $derived(bell);

  // A report is a value, not an event: the bell keeps the last one and tells a repeat apart.
  $effect(() => {
    const report = { list: list.current, locked: locked.current === true };
    bell = reported(
      untrack(() => bell),
      report,
    );
  });

  $effect(() => localStorage.setItem(SEEN, String(seen)));

  const hide = (key: string) => {
    bell = hidden(bell, key);
  };
</script>
```

- One `$state.raw`. Fields come out as `const { a, b } = $derived(bell)`; each
  name is its own derived (RX-03). Renames work and keep a template unchanged:
  `const { home: showingHome } = $derived(layers)`.
- Handlers assign `bell = action(bell, …)` directly. A Svelte write is visible
  to the next line and the next event in the same task, so no updater form is
  needed (RX-01). This is the difference from Solid 2.
- The reducer effect reads its inputs tracked and the state through `untrack`.
  The state keeps the last report (`before`, `purpose`), so a rerun with the
  same report returns the same object.
- Persistence: one small effect per stored field, keyed on a derived field.
- An element bound with `bind:this` must not share the state's name: rename
  the element (`item`, `surface`, `stripElement`).
- Initialising from a derived value at the top level warns
  `state_referenced_locally`. Keep the `// svelte-ignore state_referenced_locally`
  line when the read is deliberate (Scrolling: `$state.raw(S.initial(env))`).

### ST-04 Several actions share setup

tags: component, helper

When many exports apply actions with the same environment, write three
appliers once (Scrolling):

```ts
type Action<A extends unknown[]> = (strip: S.Strip, env: S.Env, ...args: A) => S.Strip;
const act = <A extends unknown[]>(action: Action<A>, ...args: A) => {
  strip = S.acted(strip, env, action, ...args);
};
```

`env` is a `$derived` of everything the module needs from the desktop and the
props. Import a large module as a namespace: `import * as S from "./strip"`.

### ST-05 Side effects as data

tags: effect, desktop

When an action must make the desktop do something (focus a window, open a
page), the action appends it to a field (`owed: Owed[]`). One `$effect` after
the render performs and clears it:

```ts
$effect(() => {
  const owed = strip.owed;
  if (owed.length === 0) return;
  untrack(() => {
    strip = S.told(strip, owed);
    for (const each of owed) perform(each);
  });
});
```

It runs after the DOM update, so a frame mounted in the same update exists.
The write reruns the effect once with an empty list.

### ST-06 Desktop reports before the DOM

tags: $effect.pre, effect

Use `$effect.pre` for the reducer when what it places must be drawn in the
same update (a window that opens appears in its tile at once). Otherwise
`$effect`. Say which in a comment.

### ST-07 Helper classes follow the same rule

tags: .svelte.ts, class

A reactive helper class with persistent state follows the same rule:
`#pins = $state.raw<Pins>(…)`, methods as arrow fields that do
`this.#pins = moved(this.#pins, …)` and store the result. See
`shared/bar-tray/src/pins.svelte.ts`.

### ST-08 Timers finish an action by number

tags: timer, setTimeout, action

A timer that ends something an action started (wait for a launched app, then
hide home) does not hold the decision. The starting action bumps a number in
the state; the timer applies a second action with the number it captured, and
that action returns the same value when the number is stale or the wait was
answered (`layers.ts`: `launched`, `waitedOut`). Nothing needs `clearTimeout`
to stay correct; the component clears pending timers only on teardown (RX-06).

```ts
const { launch } = layers;
const timer = setTimeout(() => {
  launching.delete(timer);
  layers = L.waitedOut(layers, launch);
}, LAUNCH_WAIT_MS);
launching.add(timer);
```

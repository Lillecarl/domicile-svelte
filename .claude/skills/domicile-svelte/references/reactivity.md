# RX: timing and reactivity

Checked against `svelte@5.59.1`. `D/` = `documentation/docs/`, `S/` =
`packages/svelte/src/internal/client/`, `G/` = `D/98-reference/.generated/`.
Only what svelte-core-bestpractices lacks or states too briefly.

### RX-01 A write is visible at once; the DOM and effects wait

tags: $state, handler, flush, tick

- A `$state`/`$state.raw` assignment is read back by the next statement, in a
  handler too. Two events in one task each see the other's write.
- DOM updates and effects flush in one microtask after the first write; writes
  in one task batch into one flush. `S/reactivity/batch.js:1239-1249`
- To read the DOM after a write: `await tick()` (event handlers, promises) or
  `flushSync()` (never inside an effect: `flush_sync_in_effect`).

### RX-02 Equality is `===`

tags: $state.raw, $derived

- Assigning the same reference wakes nothing; mutating then reassigning the
  same object wakes nothing either. Return a new object only when something
  changed. `S/reactivity/equality.js`, `S/reactivity/sources.js:111-116`
- A `$derived` that builds a new array or object each run always propagates.
  Where many readers depend on it, derive primitives or keep references.

### RX-03 Deriveds are lazy and fresh

tags: $derived

- A dirty derived recomputes when read, in a handler too.
  `S/reactivity/deriveds.js:481-495`
- `const { a, b } = $derived(x)` gives one derived per name. Plain
  destructuring of state or props copies once.
- A derived tracks only synchronous reads; reads after an `await` in a called
  function are not tracked.
- Writing state inside a derived or a template expression throws
  `state_unsafe_mutation`.
- A derived created inside a component dies with it (`derived_inert` warning,
  value frozen). Do not lazily create a long-lived object with `$derived`
  fields inside a component that can unmount. `S/reactivity/deriveds.js:430-443`

### RX-04 Effect order

tags: $effect, $effect.pre, bind:this

- Each flush runs render effects (template, `$effect.pre`) first, then all
  `$effect`s. A child's `$effect` runs before its parent's.
  `S/reactivity/effects.js:209-258`
- `$effect.pre` runs synchronously where it is declared during init: before
  the component's DOM exists and before `bind:this` is set. Guard element
  reads.
- `bind:this` is set by an effect created with the element: available in the
  parent's top-level `$effect` and in handlers, `null` (not `undefined`) after
  the element goes. Call through it as `ref?.fn()`.
  `S/dom/elements/bindings/this.js:35-71`

### RX-05 `untrack` and effects that write

tags: untrack, effect, loop

- An effect that writes state it reads loops (`effect_update_depth_exceeded`).
  Read the state through `untrack(() => x)`; read the inputs tracked.
- `untrack(fn)` covers the whole synchronous call tree of `fn`. Use it around
  imperative desktop calls whose getters read state you do not want as
  dependencies: `untrack(() => windows.focusShell())`.
- To name an effect's triggers explicitly: `void dep;` lines, then the work in
  `untrack`. Scrolling's settle effects do this.
- A subscription started in an effect may call back synchronously; start it
  inside `untrack` (inference from the above, not a doc statement).
- An effect depends only on what its last run read: a conditional read
  changes the dependencies.

### RX-06 Teardown

tags: $effect, cleanup, timer

- The returned function runs before each rerun and on destroy. A teardown
  reads the values from before the change; capture what it needs in the
  closure anyway.
- Every timer or listener an effect starts is cleared in its teardown.
  Timers kept across reruns go in one more effect whose only job is the
  teardown: `$effect(() => () => clearAll())` (`let-go.svelte.ts`).
- Prefer an effect teardown over `onMount`/`onDestroy` in new code.

### RX-07 Where effects may be created

tags: $effect, class, $effect.root

- `$effect` needs a parent: component init, or inside another effect. In a
  handler, an SDK callback, at module level or after an `await` it throws
  `effect_orphan`. `G/client-errors.md:93-101`
- A helper class or `follow…` function that creates effects is constructed
  during component init and dies with the component. Its doc comment says so:
  "Call while a component starts: it follows … with an effect."
- Something that must outlive components uses `$effect.root` and keeps the
  returned destroy function.

### RX-08 Collections

tags: SvelteMap, SvelteSet

- `SvelteMap.get`/`has` track per key; iteration and `size` track the whole
  map. `set(k, sameRef)` wakes nothing. Values are not deeply reactive.
  `packages/svelte/src/reactivity/map.js`
- In the one-value pattern use `ReadonlyMap` inside the `$state.raw` value and
  replace it; `SvelteMap` is for helper classes that mutate in place.

### RX-09 `createSubscriber`

tags: createSubscriber, watch, listen

- `subscribe()` registers only in a tracking context (effect, derived,
  template). `start` runs once while anyone subscribes; stop runs a microtask
  after the last unsubscribes. The getter must return the live value when
  nobody subscribes. `packages/svelte/src/reactivity/create-subscriber.js:54-95`
- So `watch(...).current` read in a handler returns the current SDK value but
  subscribes nothing. That is correct.

### RX-10 Proxies

tags: $state, proxy

- `$state` proxies plain objects and arrays only; class instances, `Map`s and
  DOM nodes stay raw. A proxy is not `===` its source.
- `(obj.list ??= []).push(x)` on a proxy pushes into the raw array: split it.
- Log state with `$state.snapshot(x)` or `$inspect`, not `console.log(x)`.
- Prefer `$state.raw` for anything replaced as a whole: desktop lists, reports,
  pure-module values.

### RX-11 Props and bindings

tags: $props, $bindable, bind

- Do not mutate a prop; use a callback prop or `$bindable`.
- A bound `$bindable(fallback)` needs a defined value from the parent
  (`props_invalid_value`).
- `bind:` to a field of a `$state.raw` value warns
  `binding_property_non_reactive` and the write is lost.
- Event attribute names are lowercase: `onclick`, and for callback props too
  (`onclose`, `onfocus`).

### RX-12 Async features are off

tags: await, experimental

Await expressions, `$effect.pending`, `$state.eager` and `fork` need
`experimental.async`, which this repository does not enable. Do not use them.

# @domicile-svelte/keybinds

Key bindings for a domicile shell, and the explorer that lists them.

## Key tables

A key table is a set of bindings that is active only some of the time, like
tmux's tables. While a table is open, its bindings come first.

Give a binding a `table` to put it in one. A binding without a `table` is in
the root table, which is always active.

```ts
{ chord: "Meta+Return", group: "Apps", label: "Terminal", run: openTerminal },
{ chord: "Meta+Return", table: "overview", group: "Focus", label: "Choose the window", run: closeOverview },
```

The shell says which tables are open, and `resolve` finds what a chord runs:

```ts
resolve(bindings, "Meta+Return", [{ name: "overview" }])?.run();
```

- The table opened last is asked first, then the tables under it, then root.
- A chord that an open table does not bind falls through to the tables under
  it.
- A table with `swallows: true` stops that: a chord it does not bind does
  nothing.

### Why the overview has a table

You choose a window in the overview with Return. Often your hand is still on
Meta from the key that opened it, so the keyboard sends Meta+Return, and the
root table opens a terminal. In the overview table, Meta+Return chooses the
window, as Return does.

### What tables do not do yet

The shell grabs every chord of every table all the time. A table changes what
a chord does, not whether apps hear it. So a table can not yet bind a plain
key, such as `h` after a prefix chord, the way tmux does: grabbing it would
take it from every app. That needs the engine to switch tables in step with
the keys, which comes with its focus work.

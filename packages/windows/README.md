# @domicile-svelte/windows

The window layout: columns of windows on a strip that scrolls sideways, one
strip per workspace. A column holds cells top to bottom. A cell holds one
window, or a stack of windows shown as tabs.

## Moving around with the keyboard

You move around with four verbs on the same four keys, `h` `j` `k` `l` (or the
arrows). The modifier picks the verb. The key picks the direction.

| Hold            | Verb  | What happens                                            |
| --------------- | ----- | ------------------------------------------------------- |
| Meta            | Go    | The focus goes to the window that way.                  |
| Meta+Shift      | Carry | The focused window goes that way.                       |
| Meta+Ctrl       | Tabs  | `h` and `l` go to the tab before or after in the stack. |
| Meta+Ctrl+Shift | Tabs  | `h` and `l` carry the tab one place in its stack.       |
| Meta+Alt        | Join  | The focused window joins the one that way.              |

Learn one rule: **Shift takes the window with you. Ctrl works inside a stack.
Alt puts the window together with another.**

### What each verb does

**Go** (`layout.go(direction)`)

- To the window that way.
- Past the last column: to the screen beside.
- Past the top or bottom of the column: to the workspace above or below.

**Carry** (`layout.carry(direction)`)

Carry never puts windows together. It always takes the window out of what it
shares on the way.

- Left or right, alone in its column: the column swaps places with the one
  beside.
- Left or right, sharing its column: the window gets a column of its own on
  that side.
- Up or down: the window swaps places with the cell above or below.
- A tab in a stack: it leaves the stack, to a column of its own (left, right)
  or a cell of its own (up, down).
- Past the last column: the column goes to the screen beside.
- Past the top or bottom of the column: the window goes to the workspace above
  or below.

**Join** (`layout.join(direction)`)

Join is the opposite of carry. Carry the window back out to undo it.

- Left or right: the window becomes the bottom cell of the column beside.
- Up or down: the window becomes a tab in the cell above or below.
- With nothing that way, nothing happens.

## Why these defaults

The keys you press most get the easiest modifiers. Your thumb holds Meta, so
Shift and Ctrl, under the little finger, are easy to add. Alt is a second
thumb key, and pressing both with one thumb is awkward, so it gets the rarest
verb.

1. **Go** is what you do all the time, so it takes Meta alone.
2. **Carry** is the next most common: you put a window where you want it. Shift
   is the usual "take it along" modifier.
3. **Tabs** come next, when you use stacks: Ctrl.
4. **Join** is the rarest: you build a column or a stack now and then. It gets
   Alt.

The edges continue to the next place instead of stopping. A window at the end
of the strip goes on to the next screen, and one at the end of its column goes
on to the next workspace. So the same keys reach everything, and a key never
does nothing in the middle of a row.

## Your own bindings

The verbs are plain methods on the layout. Bind them to any chord:

```ts
{ chord: "Meta+Shift+L", group: "Move", label: "Carry right", run: () => layout()?.carry("right") }
```

`direction` is `"left"`, `"right"`, `"up"` or `"down"`.

The layout also has the single steps the verbs are built from, for a shell that
wants them on keys of their own:

| Method                            | What it does                                                        |
| --------------------------------- | ------------------------------------------------------------------- |
| `move(direction)`                 | Go, but up and down stop at the end of the column.                  |
| `moveColumn(to)`                  | Move the column left, right, first or last.                         |
| `moveWindow(up \| down)`          | Swap the cell with the one above or below.                          |
| `consumeOrExpel(side)`            | niri's consume-or-expel on the whole cell.                          |
| `consume()`, `expel()`            | Take the next column's top cell in; put the cell in its own column. |
| `stackOrUnstack(side)`            | Into or out of the stack in the column beside.                      |
| `pullIntoStack()`                 | The next column's top cell joins this stack.                        |
| `unstack()`                       | The tab leaves its stack for a cell under it.                       |
| `focusTab(side)`, `moveTab(side)` | Go or carry inside a stack: `"previous"` or `"next"`.               |
| `moveToScreen(target)`            | The column to the screen left, right, or by name.                   |
| `moveToWorkspace(target)`         | The column to the workspace up, down, previous, or by number.       |

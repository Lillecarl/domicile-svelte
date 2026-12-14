/**
 * A scrolling layout as niri has it: windows in columns on a strip, each
 * column split top to bottom into cells with a width of its own. A cell is a
 * stack of windows, its tabs, of which one shows. Pure functions over window
 * ids.
 */
export type Column = {
  /** Every window, top to bottom. */
  readonly windows: readonly string[];
  /** A proportion of the view's width, gaps left out. */
  readonly width: number;
  /** Maximized: the view's whole width, over `width`, which it returns to. */
  readonly full: boolean;
  /**
   * Windows that share a cell, two or more each. A window in none has a cell
   * of its own. Read through `cellsOf`, which ignores a window not in
   * `windows`, so code that only filters `windows` keeps a column valid.
   */
  readonly stacks?: readonly Stack[];
};

/** Windows in one cell, in tab order, and the one that shows. */
export type Stack = { readonly tabs: readonly string[]; readonly front: string };

export type Columns = readonly Column[];

export type Direction = "left" | "right" | "up" | "down";

/** A column of `windows` at `width`, not maximized. */
export const columnOfWidth = (windows: readonly string[], width: number): Column => ({ windows, width, full: false });

/** The column holding `id`, or -1. */
export const columnOf = (columns: Columns, id: string | undefined): number =>
  id === undefined ? -1 : columns.findIndex((column) => column.windows.includes(id));

/** `column`'s cells, top to bottom, each where its first window is. */
export const cellsOf = (column: Column): Stack[] => {
  const cells: Stack[] = [];
  const done = new Set<string>();
  for (const id of column.windows) {
    if (done.has(id)) {
      continue;
    }
    const stack = column.stacks?.find(({ tabs }) => tabs.includes(id));
    const tabs = stack?.tabs.filter((tab) => column.windows.includes(tab) && !done.has(tab)) ?? [];
    if (stack === undefined || tabs.length < 2) {
      done.add(id);
      cells.push({ tabs: [id], front: id });
      continue;
    }
    for (const tab of tabs) {
      done.add(tab);
    }
    cells.push({ tabs, front: tabs.includes(stack.front) ? stack.front : (tabs[0] ?? id) });
  }
  return cells;
};

/** `column` holding `cells`, top to bottom. */
export const withCells = (column: Column, cells: readonly Stack[]): Column => {
  const { stacks: _, ...rest } = column;
  const stacks = cells.filter(({ tabs }) => tabs.length > 1);
  return { ...rest, windows: cells.flatMap(({ tabs }) => tabs), ...(stacks.length > 0 ? { stacks } : {}) };
};

const cell = (id: string): Stack => ({ tabs: [id], front: id });

/** Where `id` is: its column, the cell in it and the cell's tabs; `undefined` off the strip. */
export const cellOf = (
  columns: Columns,
  id: string | undefined,
): { at: number; row: number; cells: Stack[]; stack: Stack } | undefined => {
  const at = columnOf(columns, id);
  const column = columns[at];
  if (column === undefined || id === undefined) {
    return undefined;
  }
  const cells = cellsOf(column);
  const row = cells.findIndex(({ tabs }) => tabs.includes(id));
  const stack = cells[row];
  return stack === undefined ? undefined : { at, row, cells, stack };
};

/**
 * The windows nearest `id` that show, nearest first: the other cells of its
 * column, then the columns beside it, the left one before the right. A
 * window that comes to show where nothing was drawn moves in with them.
 */
export const shownNear = (columns: Columns, id: string): string[] => {
  const at = columnOf(columns, id);
  const column = columns[at];
  if (column === undefined) {
    return [];
  }
  const fronts = (each: Column | undefined) => (each === undefined ? [] : cellsOf(each).map(({ front }) => front));
  const near = fronts(column).filter((front) => front !== id && !cellOf([column], id)?.stack.tabs.includes(front));
  for (let step = 1; step < columns.length; step += 1) {
    near.push(...fronts(columns[at - step]), ...fronts(columns[at + step]));
  }
  return near;
};

/** The stacks of two or more windows in `columns`. */
export const stacksIn = (columns: Columns): Stack[] =>
  columns.flatMap((column) => cellsOf(column).filter(({ tabs }) => tabs.length > 1));

/**
 * `columns` with each stack's closed tabs dropped. The tab after a closed
 * front, else the one before, shows in its place.
 */
const pruned = (columns: Columns, open: ReadonlySet<string>): Columns =>
  columns.map((column) => {
    if (column.stacks === undefined) {
      return column;
    }
    const stacks = column.stacks.flatMap(({ tabs, front }) => {
      const kept = tabs.filter((tab) => open.has(tab));
      if (kept.length < 2) {
        return [];
      }
      const at = tabs.indexOf(front);
      const next = [...tabs.slice(at + 1), ...tabs.slice(0, at).reverse()].find((tab) => open.has(tab));
      return [{ tabs: kept, front: open.has(front) ? front : (next ?? kept[0] ?? front) }];
    });
    const { stacks: _, ...rest } = column;
    return stacks.length > 0 ? { ...rest, stacks } : rest;
  });

/**
 * `columns` with closed windows dropped, emptied columns removed, and each new
 * window in `open` added as a column of its own, `width` wide, right after the
 * one holding `focused` (at the end when nothing is focused).
 */
export const sync = (
  columns: Columns,
  open: readonly string[],
  focused: string | undefined,
  width: number,
  /** The window a new one joins the stack of, as a tab after it, if any. */
  joins: (id: string) => string | undefined = () => undefined,
): Columns => {
  const kept = pruned(
    columns
      .map((column) => ({ ...column, windows: column.windows.filter((id) => open.includes(id)) }))
      .filter((column) => column.windows.length > 0),
    new Set(open),
  );
  const placed = new Set(kept.flatMap((column) => column.windows));
  const added = open.filter((id) => !placed.has(id));
  const at = columnOf(kept, focused);
  const after = at === -1 ? kept.length : at + 1;
  const joining = added.filter((id) => columnOf(kept, joins(id)) !== -1);
  const alone = added.filter((id) => !joining.includes(id));
  const synced = [...kept.slice(0, after), ...alone.map((id) => columnOfWidth([id], width)), ...kept.slice(after)];
  return joining.reduce<Columns>((now, id) => stackedWith(now, id, joins(id) ?? id), synced);
};

/**
 * The window to focus from `focused` in `direction`, or `undefined` at the
 * edge. Moving between columns keeps the row, clamped to the column's height.
 */
export const neighbor = (columns: Columns, focused: string | undefined, direction: Direction): string | undefined => {
  const here = cellOf(columns, focused);
  if (here === undefined) {
    const first = columns[0];
    return first === undefined ? undefined : cellsOf(first)[0]?.front;
  }
  const { at, row, cells } = here;
  switch (direction) {
    case "up":
      return cells[row - 1]?.front;
    case "down":
      return cells[row + 1]?.front;
    case "left":
    case "right": {
      const next = columns[direction === "left" ? at - 1 : at + 1];
      const nextCells = next === undefined ? [] : cellsOf(next);
      return nextCells[Math.min(row, nextCells.length - 1)]?.front;
    }
  }
};

/**
 * The window that takes `closed`'s place when it closes, from `columns` as
 * they were with it: the next tab in its stack, else the one before, else the
 * next cell in its column, else the one above, else the column to its right,
 * else the one to its left, in the row it was in where that column has one.
 * `undefined` when it was the only window, or is not on the strip.
 */
export const successor = (columns: Columns, closed: string): string | undefined => {
  const here = cellOf(columns, closed);
  if (here === undefined) {
    return undefined;
  }
  const { at, row, cells, stack } = here;
  const tab = stack.tabs.indexOf(closed);
  const inStack = stack.tabs[tab + 1] ?? stack.tabs[tab - 1];
  const inColumn = inStack ?? (cells[row + 1] ?? cells[row - 1])?.front;
  if (inColumn !== undefined) {
    return inColumn;
  }
  const beside = columns[at + 1] ?? columns[at - 1];
  const besideCells = beside === undefined ? [] : cellsOf(beside);
  return besideCells[Math.min(row, besideCells.length - 1)]?.front;
};

/** The window in the first or last column, in the row `focused` is in. */
export const edge = (columns: Columns, focused: string | undefined, end: "first" | "last"): string | undefined => {
  const row = cellOf(columns, focused)?.row ?? 0;
  const column = end === "first" ? columns[0] : columns.at(-1);
  const cells = column === undefined ? [] : cellsOf(column);
  return cells[Math.min(row, cells.length - 1)]?.front;
};

const insertAt = (columns: Columns, index: number, column: Column): Columns => [
  ...columns.slice(0, index),
  column,
  ...columns.slice(index),
];

/** `columns` with column `at` holding `cells`, and gone when they are none. */
export const setCells = (columns: Columns, at: number, cells: readonly Stack[]): Columns =>
  columns.flatMap((column, index) => (index !== at ? [column] : cells.length === 0 ? [] : [withCells(column, cells)]));

/**
 * niri's consume-or-expel-window-left and -right, on `id`'s cell, its whole
 * stack. A cell sharing its column leaves it for a column of its own on that
 * side, `width` wide; a cell alone joins the bottom of the column on that
 * side. Nothing changes at the edge.
 */
export const consumeOrExpel = (columns: Columns, id: string, side: "left" | "right", width: number): Columns => {
  const here = cellOf(columns, id);
  if (here === undefined) {
    return columns;
  }
  const { at, row, cells, stack } = here;
  const rest = cells.filter((_, index) => index !== row);
  if (rest.length > 0) {
    return insertAt(
      setCells(columns, at, rest),
      side === "left" ? at : at + 1,
      withCells(columnOfWidth([], width), [stack]),
    );
  }
  const to = side === "left" ? at - 1 : at + 1;
  const target = columns[to];
  if (target === undefined) {
    return columns;
  }
  return setCells(setCells(columns, to, [...cellsOf(target), stack]), at, []);
};

/** niri's consume-window-into-column: the next column's top cell joins the bottom of `id`'s column. */
export const consume = (columns: Columns, id: string): Columns => {
  const here = cellOf(columns, id);
  const next = columns[(here?.at ?? -2) + 1];
  if (here === undefined || next === undefined) {
    return columns;
  }
  const [taken, ...left] = cellsOf(next);
  if (taken === undefined) {
    return columns;
  }
  return setCells(setCells(columns, here.at + 1, left), here.at, [...here.cells, taken]);
};

/** niri's expel-window-from-column: `id`'s cell leaves for a column of its own on the right. */
export const expel = (columns: Columns, id: string, width: number): Columns =>
  (cellOf(columns, id)?.cells.length ?? 0) > 1 ? consumeOrExpel(columns, id, "right", width) : columns;

/** `columns` without `id`, its stack showing the tab that would take its place. */
export const lifted = (columns: Columns, id: string): Columns => {
  const here = cellOf(columns, id);
  if (here === undefined) {
    return columns;
  }
  const { at, row, cells, stack } = here;
  const tabs = stack.tabs.filter((tab) => tab !== id);
  const front = stack.front !== id ? stack.front : (successor(columns, id) ?? tabs[0]);
  const left = tabs.length === 0 || front === undefined ? [] : [{ tabs, front }];
  return setCells(columns, at, [...cells.slice(0, row), ...left, ...cells.slice(row + 1)]);
};

/** `id` as a tab right after `anchor`, in front, out of wherever it was. */
export const stackedWith = (columns: Columns, id: string, anchor: string): Columns => {
  if (id === anchor) {
    return columns;
  }
  const rest = lifted(columns, id);
  const here = cellOf(rest, anchor);
  if (here === undefined) {
    return columns;
  }
  const { at, row, cells, stack } = here;
  const after = stack.tabs.indexOf(anchor) + 1;
  const tabs = [...stack.tabs.slice(0, after), id, ...stack.tabs.slice(after)];
  return setCells(
    rest,
    at,
    cells.map((each, index) => (index === row ? { tabs, front: id } : each)),
  );
};

/**
 * The mirror of `consumeOrExpel` for stacks. A tab leaves its stack for a
 * column of its own on that side, `width` wide; a window alone in its cell
 * joins, as the last tab, the stack in its row of the column on that side.
 * Nothing changes at the edge.
 */
export const stackOrUnstack = (columns: Columns, id: string, side: "left" | "right", width: number): Columns => {
  const here = cellOf(columns, id);
  if (here === undefined) {
    return columns;
  }
  const { at, row, stack } = here;
  if (stack.tabs.length > 1) {
    const rest = lifted(columns, id);
    return insertAt(rest, side === "left" ? at : at + 1, columnOfWidth([id], width));
  }
  const target = columns[side === "left" ? at - 1 : at + 1];
  const targetCells = target === undefined ? [] : cellsOf(target);
  const into = targetCells[Math.min(row, targetCells.length - 1)];
  return into === undefined ? columns : stackedWith(columns, id, into.tabs.at(-1) ?? into.front);
};

/** The mirror of `consume` for stacks: the next column's top cell joins `id`'s stack as its last tabs. */
export const pullIntoStack = (columns: Columns, id: string): Columns => {
  const here = cellOf(columns, id);
  const next = columns[(here?.at ?? -2) + 1];
  if (here === undefined || next === undefined) {
    return columns;
  }
  const [taken, ...left] = cellsOf(next);
  if (taken === undefined) {
    return columns;
  }
  const { at, row, cells, stack } = here;
  const joined = { tabs: [...stack.tabs, ...taken.tabs], front: stack.front };
  return setCells(
    setCells(columns, at + 1, left),
    at,
    cells.map((each, index) => (index === row ? joined : each)),
  );
};

/** The mirror of `expel` for stacks: `id` leaves its stack for a cell of its own right under it. */
export const unstack = (columns: Columns, id: string): Columns => {
  const here = cellOf(columns, id);
  if (here === undefined || here.stack.tabs.length < 2) {
    return columns;
  }
  const rest = lifted(columns, id);
  const { at, row, cells } =
    cellOf(
      rest,
      here.stack.tabs.find((tab) => tab !== id),
    ) ?? here;
  return setCells(rest, at, [...cells.slice(0, row + 1), cell(id), ...cells.slice(row + 1)]);
};

/** `columns` with `id` in front of its stack. The same columns when it is already. */
export const toFront = (columns: Columns, id: string): Columns => {
  const here = cellOf(columns, id);
  if (here === undefined || here.stack.front === id) {
    return columns;
  }
  const { at, row, cells, stack } = here;
  return setCells(
    columns,
    at,
    cells.map((each, index) => (index === row ? { ...stack, front: id } : each)),
  );
};

/** The tab before or after `id` in its stack, around the ends; `undefined` in no stack. */
export const tabBeside = (columns: Columns, id: string, side: "previous" | "next"): string | undefined => {
  const tabs = cellOf(columns, id)?.stack.tabs ?? [];
  if (tabs.length < 2) {
    return undefined;
  }
  const at = tabs.indexOf(id) + (side === "previous" ? -1 : 1);
  return tabs[(at + tabs.length) % tabs.length];
};

/** The `n`th tab, from 1, of `id`'s stack; past the last, the last. */
export const nthTab = (columns: Columns, id: string, n: number): string | undefined => {
  const tabs = cellOf(columns, id)?.stack.tabs ?? [];
  return tabs.length < 2 ? undefined : tabs[Math.min(Math.max(0, n - 1), tabs.length - 1)];
};

/** `id` moved one place in its stack. Nothing changes at an end. */
export const moveTab = (columns: Columns, id: string, side: "previous" | "next"): Columns => {
  const here = cellOf(columns, id);
  if (here === undefined) {
    return columns;
  }
  const { at, row, cells, stack } = here;
  const from = stack.tabs.indexOf(id);
  const to = from + (side === "previous" ? -1 : 1);
  const other = stack.tabs[to];
  if (other === undefined) {
    return columns;
  }
  const tabs = [...stack.tabs];
  tabs[from] = other;
  tabs[to] = id;
  return setCells(
    columns,
    at,
    cells.map((each, index) => (index === row ? { ...stack, tabs } : each)),
  );
};

/** `id`'s column moved one place left or right, or to the first or last place. */
export const moveColumn = (columns: Columns, id: string, to: "left" | "right" | "first" | "last"): Columns => {
  const at = columnOf(columns, id);
  const column = columns[at];
  if (column === undefined) {
    return columns;
  }
  const rest = columns.filter((_, index) => index !== at);
  const index = { left: Math.max(0, at - 1), right: Math.min(rest.length, at + 1), first: 0, last: rest.length }[to];
  return insertAt(rest, index, column);
};

/** `id`'s cell moved one place up or down in its column. */
export const moveWindow = (columns: Columns, id: string, direction: "up" | "down"): Columns => {
  const here = cellOf(columns, id);
  if (here === undefined) {
    return columns;
  }
  const { at, row, cells, stack } = here;
  const other = direction === "up" ? row - 1 : row + 1;
  const swapped = cells[other];
  if (swapped === undefined) {
    return columns;
  }
  const moved = [...cells];
  moved[row] = swapped;
  moved[other] = stack;
  return setCells(columns, at, moved);
};

/**
 * Carry `id` one step `direction`, out of anything it shares on the way. A
 * window alone in its column swaps with the column beside; one sharing its
 * column leaves for a column of its own on that side; a tab leaves its stack.
 * Up and down it swaps with the cell beside, or a tab leaves its stack for a
 * cell of its own. `"edge"` when nothing lies that way: the caller may carry
 * it on to another screen or workspace.
 */
export const carried = (columns: Columns, id: string, direction: Direction, width: number): Columns | "edge" => {
  const here = cellOf(columns, id);
  if (here === undefined) {
    return "edge";
  }
  const { at, row, cells, stack } = here;
  const tab = stack.tabs.length > 1;
  if (direction === "left" || direction === "right") {
    if (tab) {
      return insertAt(lifted(columns, id), direction === "left" ? at : at + 1, columnOfWidth([id], width));
    }
    if (cells.length > 1) {
      return consumeOrExpel(columns, id, direction, width);
    }
    return columns[direction === "left" ? at - 1 : at + 1] === undefined ? "edge" : moveColumn(columns, id, direction);
  }
  if (tab) {
    const rest = lifted(columns, id);
    const there = cellOf(
      rest,
      stack.tabs.find((each) => each !== id),
    );
    if (there === undefined) {
      return columns;
    }
    const to = direction === "up" ? there.row : there.row + 1;
    return setCells(rest, there.at, [...there.cells.slice(0, to), cell(id), ...there.cells.slice(to)]);
  }
  return cells[direction === "up" ? row - 1 : row + 1] === undefined ? "edge" : moveWindow(columns, id, direction);
};

/**
 * Join `id` to its neighbor `direction`: left or right, the column beside, as
 * its bottom cell; up or down, the cell beside, as its last tab. A tab goes
 * alone. Unchanged when nothing lies that way.
 */
export const joined = (columns: Columns, id: string, direction: Direction): Columns => {
  const here = cellOf(columns, id);
  if (here === undefined) {
    return columns;
  }
  const { at, row, cells } = here;
  if (direction === "left" || direction === "right") {
    // Found again by a window in it: lifting `id` can take its own column away.
    const anchor = columns[direction === "left" ? at - 1 : at + 1]?.windows[0];
    if (anchor === undefined) {
      return columns;
    }
    const rest = lifted(columns, id);
    const to = columnOf(rest, anchor);
    const target = rest[to];
    return target === undefined ? columns : setCells(rest, to, [...cellsOf(target), cell(id)]);
  }
  const beside = cells[direction === "up" ? row - 1 : row + 1];
  return beside === undefined ? columns : stackedWith(columns, id, beside.tabs.at(-1) ?? beside.front);
};

/** `id`'s column maximized, or at its width. */
export const setFull = (columns: Columns, id: string, full: boolean): Columns =>
  columns.map((column) => (column.windows.includes(id) ? { ...column, full } : column));

/** `id`'s column maximized, or back to its width. */
export const toggleFull = (columns: Columns, id: string): Columns =>
  columns.map((column) => (column.windows.includes(id) ? { ...column, full: !column.full } : column));

/**
 * niri's switch-preset-column-width: `id`'s column at the first of `presets`
 * wider than it is, or the first of them after the widest. It stops being
 * maximized.
 */
export const nextPreset = (columns: Columns, id: string, presets: readonly number[]): Columns =>
  columns.map((column) => {
    if (!column.windows.includes(id)) {
      return column;
    }
    const width = presets.find((preset) => preset > column.width + 1e-6) ?? presets[0] ?? column.width;
    return { ...column, width, full: false };
  });

export type Box = { x: number; y: number; width: number; height: number };

export type Span = { start: number; end: number };

export type Sizes = {
  view: number;
  gap: number;
  height: number;
  /** A stack's tab strip, over its windows. */
  tabs?: TabStrip;
};

/** A tab strip's rows: each `row` high, `gap` apart; a row holds as many tabs as fit `least` wide. */
export type TabStrip = { row: number; least: number; gap: number };

/** How many rows `count` tabs take on a strip `width` wide. */
export const tabRows = (count: number, width: number, { least, gap }: TabStrip): number =>
  Math.ceil(count / Math.max(1, Math.floor((width + gap) / (Math.max(1, least) + gap))));

/** How high the strip of a stack of `count` windows is, `width` wide: none for a window alone. */
export const stripHeight = (count: number, width: number, strip: TabStrip | undefined): number => {
  if (count < 2 || strip === undefined) {
    return 0;
  }
  const rows = tabRows(count, width, strip);
  return rows * strip.row + (rows - 1) * strip.gap;
};

/** Where each column starts and ends on the strip, before scrolling. */
export const spans = (columns: Columns, { view, gap }: Pick<Sizes, "view" | "gap">): Span[] => {
  let start = 0;
  return columns.map((column) => {
    const end = start + Math.max(0, column.full ? view : (view - gap) * column.width);
    const span = { start, end };
    start = end + gap;
    return span;
  });
};

/**
 * Each window's box on the strip, before scrolling: columns side by side,
 * cells in a column sharing `height`, `gap` apart. Every tab of a stack has
 * the same box, under the stack's tab strip.
 */
export const place = (columns: Columns, sizes: Sizes): Map<string, Box> => {
  const across = spans(columns, sizes);
  return new Map(
    columns.flatMap((column, index) => {
      const { start, end } = across[index] ?? { start: 0, end: 0 };
      const cells = cellsOf(column);
      const each = Math.max(0, (sizes.height - sizes.gap * (cells.length - 1)) / cells.length);
      return cells.flatMap(({ tabs }, row) => {
        const top = Math.min(stripHeight(tabs.length, end - start, sizes.tabs), each);
        const box = { x: start, y: row * (each + sizes.gap) + top, width: end - start, height: each - top };
        return tabs.map((id): [string, Box] => [id, box]);
      });
    }),
  );
};

/** The strip's scroll offset that shows `span` whole, moving as little as possible from `scroll`. */
export const scrollTo = (scroll: number, span: Span, view: number): number => {
  if (span.start < scroll) {
    return span.start;
  }
  if (span.end > scroll + view) {
    return span.end - view;
  }
  return scroll;
};

/**
 * The scroll offset nearest `scroll` that shows no empty view past either end
 * of the strip: 0 when the strip is narrower than the view.
 */
export const filled = (scroll: number, across: readonly Span[], view: number): number =>
  Math.max(0, Math.min(scroll, (across.at(-1)?.end ?? 0) - view));

/** The strip's scroll offset that puts `span` in the middle of the view. */
export const center = (span: Span, view: number): number => (span.start + span.end) / 2 - view / 2;

/**
 * Workspaces as niri has them, one under the other: strips of columns, always
 * an empty one at the end. Each screen has its own, as each of niri's
 * monitors does. Pure functions over window keys.
 */
import { type Box, type Columns, columnOf, columnOfWidth, lifted, place, type Sizes, spans, sync } from "./columns";
import { type Drop, dropped } from "./overview";

export type Workspace = {
  readonly id: number;
  /** The screen it is on, by name. */
  readonly screen: string;
  readonly columns: Columns;
  /** Its floating windows. */
  readonly floating: readonly string[];
};

export type Workspaces = readonly Workspace[];

export const emptyWorkspace = (id: number, screen: string): Workspace => ({ id, screen, columns: [], floating: [] });

export const isEmpty = ({ columns, floating }: Workspace): boolean => columns.length === 0 && floating.length === 0;

/** The id of the workspace holding `key`. */
export const workspaceOf = (workspaces: Workspaces, key: string | undefined): number | undefined =>
  key === undefined
    ? undefined
    : workspaces.find(({ columns, floating }) => columnOf(columns, key) !== -1 || floating.includes(key))?.id;

export const windowsOf = ({ columns, floating }: Workspace): string[] => [
  ...columns.flatMap(({ windows }) => windows),
  ...floating,
];

export const mapColumns = (workspaces: Workspaces, id: number, change: (columns: Columns) => Columns): Workspaces =>
  workspaces.map((each) => (each.id === id ? { ...each, columns: change(each.columns) } : each));

/** An id no workspace in `workspaces` has. */
export const nextId = (workspaces: Workspaces): number => Math.max(0, ...workspaces.map(({ id }) => id)) + 1;

/** The screen workspace `id` is on. */
export const screenOf = (workspaces: Workspaces, id: number | undefined): string | undefined =>
  workspaces.find((each) => each.id === id)?.screen;

/**
 * Each of `screens`' workspaces, in their order, without the empty ones that
 * are neither `shown` nor its last, and with an empty one at its end. A
 * workspace on a screen not in `screens` goes to the first.
 */
export const tidied = (workspaces: Workspaces, shown: ReadonlySet<number>, screens: readonly string[]): Workspaces => {
  const [home] = screens;
  if (home === undefined) {
    return workspaces;
  }
  const placed = workspaces.map((each) => (screens.includes(each.screen) ? each : { ...each, screen: home }));
  let next = nextId(workspaces);
  return screens.flatMap((screen) => {
    const own = placed.filter((each) => each.screen === screen);
    const end = own.at(-1);
    const kept = own.filter((each) => each === end || shown.has(each.id) || !isEmpty(each));
    return end !== undefined && isEmpty(end) ? kept : [...kept, emptyWorkspace(next++, screen)];
  });
};

/**
 * `workspaces` with closed windows dropped. A window in none of them goes to
 * workspace `at`, beside `focused`, or floating; or to the workspace
 * `homeOf` names for it, at its end.
 */
export const synced = (
  workspaces: Workspaces,
  open: { readonly tiled: readonly string[]; readonly floating: readonly string[] },
  at: number,
  focused: string | undefined,
  width: number,
  /** The window a new one joins the stack of, if any. */
  joins?: (key: string) => string | undefined,
  /** Where a new window opens instead of `at`, such as an agent's own workspace. */
  homeOf?: (key: string) => number | undefined,
): Workspaces => {
  const placed = new Set(workspaces.flatMap(windowsOf));
  const ids = new Set(workspaces.map(({ id }) => id));
  const home = (key: string) => {
    const id = homeOf?.(key);
    return id !== undefined && ids.has(id) ? id : at;
  };
  return workspaces.map((each) => {
    const own = new Set(windowsOf(each));
    const mine = (key: string) => own.has(key) || (!placed.has(key) && home(key) === each.id);
    return {
      ...each,
      columns: sync(each.columns, open.tiled.filter(mine), focused, width, joins),
      floating: open.floating.filter(mine),
    };
  });
};

const without = (workspaces: Workspaces, keys: readonly string[]): Workspaces =>
  workspaces.map((each) => ({
    ...each,
    columns: keys.reduce(lifted, each.columns),
    floating: each.floating.filter((key) => !keys.includes(key)),
  }));

/**
 * `key`, or its whole column, moved to workspace `to`: a column of its own
 * after the one holding `after`, or at the end.
 */
export const movedTo = (
  workspaces: Workspaces,
  key: string,
  to: number,
  what: "column" | "window",
  after: string | undefined,
): Workspaces => {
  const from = workspaces.find(({ id }) => id === workspaceOf(workspaces, key));
  if (from === undefined || from.id === to || !workspaces.some(({ id }) => id === to)) {
    return workspaces;
  }
  if (from.floating.includes(key)) {
    return without(workspaces, [key]).map((each) =>
      each.id === to ? { ...each, floating: [...each.floating, key] } : each,
    );
  }
  const column = from.columns[columnOf(from.columns, key)];
  if (column === undefined) {
    return workspaces;
  }
  const moved = what === "column" ? column : { ...columnOfWidth([key], column.width), full: column.full };
  return mapColumns(without(workspaces, moved.windows), to, (columns) => {
    const at = columnOf(columns, after);
    const index = at === -1 ? columns.length : at + 1;
    return [...columns.slice(0, index), moved, ...columns.slice(index)];
  });
};

/**
 * `key`, or its whole column, moved to a new workspace above all the others
 * of its screen, which each move down a place. Unchanged when it is all its
 * workspace holds: that workspace would only be left empty.
 */
export const movedToNewFirst = (workspaces: Workspaces, key: string, what: "column" | "window"): Workspaces => {
  const from = workspaceOf(workspaces, key);
  const screen = screenOf(workspaces, from);
  if (screen === undefined) {
    return workspaces;
  }
  const first = nextId(workspaces);
  const at = workspaces.findIndex((each) => each.screen === screen);
  const added = [...workspaces.slice(0, at), emptyWorkspace(first, screen), ...workspaces.slice(at)];
  const moved = movedTo(added, key, first, what, undefined);
  const left = moved.find(({ id }) => id === from);
  return left === undefined || isEmpty(left) ? workspaces : moved;
};

/** `key` dropped at `drop`, in any workspace, or into workspace `drop`. */
export const droppedIn = (workspaces: Workspaces, key: string, drop: Drop | number, width: number): Workspaces => {
  if (typeof drop === "number") {
    return movedTo(workspaces, key, drop, "window", undefined);
  }
  const to = workspaceOf(workspaces, drop.anchor);
  const from = workspaces.find(({ id }) => id === workspaceOf(workspaces, key));
  if (to === undefined || from === undefined || drop.anchor === key) {
    return workspaces;
  }
  if (from.id === to) {
    return mapColumns(workspaces, to, (columns) => dropped(columns, key, drop, width));
  }
  // Its column goes with it, so it keeps its width where it has a column of its own.
  const column = from.columns[columnOf(from.columns, key)] ?? columnOfWidth([key], width);
  return mapColumns(without(workspaces, [key]), to, (columns) =>
    dropped([...columns, { ...columnOfWidth([key], column.width), full: column.full }], key, drop, width),
  );
};

export type Row = { readonly y: number; readonly height: number };

/** Where each workspace is, down from `current`. An empty one is `empty` high. */
export const rowsOf = (
  workspaces: Workspaces,
  current: number,
  { height, gap, empty }: { height: number; gap: number; empty: number },
): Map<number, Row> => {
  let y = 0;
  const rows = workspaces.map((each): [number, Row] => {
    const row = { y, height: isEmpty(each) ? empty : height };
    y += row.height + gap;
    return [each.id, row];
  });
  const start = rows.find(([id]) => id === current)?.[1].y ?? 0;
  return new Map(rows.map(([id, row]) => [id, { ...row, y: row.y - start }]));
};

/** The row `y` is in or nearest above. */
export const rowAt = (rows: ReadonlyMap<number, Row>, y: number): number | undefined =>
  [...rows].findLast(([, row]) => row.y <= y)?.[0] ?? [...rows][0]?.[0];

/**
 * Each window's box, in its screen's `sizes`, moved by `shift` of its
 * workspace and down its row.
 */
export const placeAll = (
  workspaces: Workspaces,
  sizesOf: (screen: string) => Sizes,
  rows: ReadonlyMap<number, Row>,
  shift: (workspace: Workspace) => { readonly x: number; readonly y: number },
): Map<string, Box> =>
  new Map(
    workspaces.flatMap((each) => {
      const by = shift(each);
      return [...place(each.columns, sizesOf(each.screen))].map(([key, box]): [string, Box] => [
        key,
        { ...box, x: box.x + by.x, y: box.y + by.y + (rows.get(each.id)?.y ?? 0) },
      ]);
    }),
  );

/** How wide the widest strip is. */
export const widest = (workspaces: Workspaces, sizes: Pick<Sizes, "view" | "gap">): number =>
  Math.max(0, ...workspaces.map(({ columns }) => spans(columns, sizes).at(-1)?.end ?? 0));

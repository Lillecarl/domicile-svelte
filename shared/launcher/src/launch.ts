import { type Item, matching, type Source } from "./item";

/** The alternatives Shift+Enter listed, and the query to go back to. */
export type Nested = {
  id: number;
  title: string;
  /** Undefined while they are looked up. */
  items: readonly Item[] | undefined;
  error?: string;
  back: string;
};

/** What one open launcher holds. */
export type Launch = {
  query: string;
  /** The row asked for; the chosen row is this, kept inside the rows there are. */
  selected: number;
  nested: Nested | undefined;
  nextId: number;
};

export const opened: Launch = { query: "", selected: 0, nested: undefined, nextId: 1 };

/** The rows for `launch`: its sources' rows, or the alternatives it lists. */
export const rowsOf = (launch: Launch, sources: readonly Source[]): readonly Item[] =>
  launch.nested === undefined
    ? sources.flatMap((source) => source.search(launch.query))
    : matching(launch.nested.items ?? [], launch.query, (item) => [item.label, item.detail ?? ""]);

export const chosenOf = (selected: number, count: number): number => Math.max(0, Math.min(selected, count - 1));

export const typed = (launch: Launch, query: string): Launch => ({ ...launch, query, selected: 0 });

export const pointed = (launch: Launch, index: number): Launch => ({ ...launch, selected: index });

/** One row down, or up for a negative `by`, among `count` rows. */
export const stepped = (launch: Launch, by: number, count: number): Launch => ({
  ...launch,
  selected: chosenOf(chosenOf(launch.selected, count) + by, count),
});

/** Lists the alternatives called `title`, from an empty query; they arrive through `found`. */
export const listed = (launch: Launch, title: string): Launch => ({
  query: "",
  selected: 0,
  nested: { id: launch.nextId, title, items: undefined, back: launch.query },
  nextId: launch.nextId + 1,
});

/** The alternatives listing `id` asked for, or why there are none. A listing gone since is left alone. */
export const found = (launch: Launch, id: number, items: readonly Item[], error?: string): Launch =>
  launch.nested?.id === id
    ? { ...launch, nested: { ...launch.nested, items, ...(error === undefined ? {} : { error }) } }
    : launch;

/** Back from the alternatives to the query they were listed from. */
export const back = (launch: Launch): Launch => ({
  ...launch,
  query: launch.nested?.back ?? "",
  nested: undefined,
  selected: 0,
});

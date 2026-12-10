import { expect, test } from "bun:test";

import type { Item, Source } from "./item";
import { back, chosenOf, found, listed, opened, pointed, rowsOf, stepped, typed } from "./launch";

const row = (label: string): Item => ({ key: label, label, run: () => undefined });
const fruit: Source = {
  search: (query) => ["apple", "banana", "cherry"].filter((name) => name.includes(query)).map(row),
};

test("typing searches every source and selects the first row", () => {
  const launch = typed(pointed(opened, 2), "an");
  expect(launch.selected).toBe(0);
  expect(rowsOf(launch, [fruit]).map(({ label }) => label)).toEqual(["banana"]);
});

test("steps stay among the rows", () => {
  const twice = stepped(stepped(opened, 1, 3), 1, 3);
  expect(twice.selected).toBe(2);
  expect(stepped(twice, 1, 3).selected).toBe(2);
  expect(stepped(opened, -1, 3).selected).toBe(0);
  expect(chosenOf(5, 2)).toBe(1);
});

test("alternatives list from an empty query, and back restores the query", () => {
  const listing = listed(typed(opened, "notes"), "Open notes with");
  expect(listing.query).toBe("");
  expect(rowsOf(listing, [fruit])).toEqual([]);
  const id = listing.nested?.id ?? 0;
  const arrived = found(listing, id, [row("editor"), row("viewer")]);
  expect(rowsOf(typed(arrived, "ed"), [fruit]).map(({ label }) => label)).toEqual(["editor"]);
  expect(back(arrived)).toMatchObject({ query: "notes", nested: undefined });
});

test("alternatives that arrive after their listing went are dropped", () => {
  const first = listed(opened, "first");
  const second = listed(back(first), "second");
  expect(found(second, first.nested?.id ?? 0, [row("late")])).toBe(second);
  expect(found(second, second.nested?.id ?? 0, [], "no openers").nested?.error).toBe("no openers");
});

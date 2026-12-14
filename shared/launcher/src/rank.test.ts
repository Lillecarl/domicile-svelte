import { expect, test } from "bun:test";

import type { Item, Source } from "./item";
import { byUse, rankedByUse, readUses, used, type Uses } from "./rank";

const row = (key: string): Item => ({ key, label: key, run: () => undefined });

test("the most used rows come first, ties keep their order", () => {
  const rows = [row("a"), row("b"), row("c"), row("d")];
  expect(byUse(rows, { c: 3, b: 1, d: 1 }).map(({ key }) => key)).toEqual(["c", "b", "d", "a"]);
  expect(byUse(rows, {}).map(({ key }) => key)).toEqual(["a", "b", "c", "d"]);
});

test("unreadable counts start over", () => {
  expect(readUses(null)).toEqual({});
  expect(readUses("not json")).toEqual({});
  expect(readUses("[1]")).toEqual({});
  expect(readUses('{"a":2,"b":"x","c":0}')).toEqual({ a: 2 });
});

test("running a row counts it and still runs it", () => {
  let uses: Uses = {};
  const ran: string[] = [];
  const source: Source = {
    search: () => ["a", "b"].map((key) => ({ ...row(key), run: () => void ran.push(key) })),
  };
  const ranked = rankedByUse(source, { read: () => uses, write: (next) => (uses = next) });
  void ranked.search("")[1]?.run();
  expect(ran).toEqual(["b"]);
  expect(uses).toEqual({ b: 1 });
  expect(ranked.search("").map(({ key }) => key)).toEqual(["b", "a"]);
});

test("ties and rows never used follow `first`", () => {
  const rows = [row("a"), row("b"), row("browser"), row("c")];
  expect(byUse(rows, {}, ["browser"]).map(({ key }) => key)).toEqual(["browser", "a", "b", "c"]);
  expect(byUse(rows, { c: 3, b: 1 }, ["browser"]).map(({ key }) => key)).toEqual(["c", "b", "browser", "a"]);
});

test("counts survive a reload", () => {
  expect(readUses(JSON.stringify(used(used({}, "a"), "a")))).toEqual({ a: 2 });
});

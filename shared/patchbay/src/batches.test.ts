import { describe, expect, test } from "bun:test";

import { nothingPending, split } from "./batches";

const all = (chunks: string[]): unknown[] => {
  let pending = nothingPending;
  const values: unknown[] = [];
  for (const chunk of chunks) {
    const read = split(pending, chunk);
    values.push(...read.values.map((value) => JSON.parse(value)));
    pending = read.pending;
  }
  return values;
};

describe("split", () => {
  test("two arrays back to back are two values", () => {
    expect(all(['[\n  { "id": 1 }\n]\n[\n  { "id": 2, "info": null }\n]\n'])).toEqual([
      [{ id: 1 }],
      [{ id: 2, info: null }],
    ]);
  });

  test("a value cut anywhere is read once it ends", () => {
    const text = '[{"id":1,"info":{"props":{"node.name":"a"}}}][{"id":2}]';
    for (let cut = 1; cut < text.length; cut++) {
      expect(all([text.slice(0, cut), text.slice(cut)])).toEqual([
        [{ id: 1, info: { props: { "node.name": "a" } } }],
        [{ id: 2 }],
      ]);
    }
  });

  test("brackets and quotes inside strings do not count", () => {
    expect(all(['[{"name":"a ] } [ \\" b"}]'])).toEqual([[{ name: 'a ] } [ " b' }]]);
  });

  test("an unfinished value waits", () => {
    const read = split(nothingPending, '[{"id":1}');
    expect(read.values).toEqual([]);
    expect(split(read.pending, "]").values).toEqual(['[{"id":1}]']);
  });
});

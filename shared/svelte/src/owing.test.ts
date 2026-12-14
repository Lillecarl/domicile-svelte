import { expect, test } from "bun:test";

import { owe, paid } from "./owing";

type State = { name: string; owed: readonly { kind: string }[] };

test("owe appends, and owing nothing keeps the same state", () => {
  const start: State = { name: "a", owed: [] };
  expect(owe(start)).toBe(start);
  expect(owe(owe(start, { kind: "x" }), { kind: "y" }).owed).toEqual([{ kind: "x" }, { kind: "y" }]);
});

test("paid drops by count, so a mapped or repeated entry still goes", () => {
  const owing: State = { name: "a", owed: [{ kind: "x" }, { kind: "x" }] };
  const read = owing.owed;
  const mapped: State = { ...owing, owed: owing.owed.map((each) => ({ ...each })) };
  const more = owe(mapped, { kind: "x" });
  expect(paid(more, read.length).owed).toEqual([{ kind: "x" }]);
  expect(paid(owing, 0)).toBe(owing);
});

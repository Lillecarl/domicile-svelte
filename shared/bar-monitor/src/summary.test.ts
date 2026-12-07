import { expect, test } from "bun:test";

import type { Chart, Sample } from "./metrics";
import { summaryOf, worstPressure } from "./summary";

const chart = (id: string, max?: number): Chart => ({ id, section: "CPU", title: id, unit: "percent", max });
const sample = (entries: [string, number | undefined, [string, number][]][]): Sample =>
  new Map(entries.map(([id, max, values]) => [id, { chart: chart(id, max), values: new Map(values) }]));

test("sums busy CPU time, leaving I/O wait out", () => {
  const { cpu } = summaryOf(
    sample([
      [
        "cpu",
        100,
        [
          ["user", 20],
          ["system", 5],
          ["I/O wait", 30],
        ],
      ],
    ]),
  );
  expect(cpu).toBe(25);
});

test("memory counts used and shared, not cache", () => {
  const { memory, swap } = summaryOf(
    sample([
      [
        "memory",
        1000,
        [
          ["used", 300],
          ["shared", 50],
          ["cache", 400],
        ],
      ],
      ["swap", 0, [["used", 0]]],
    ]),
  );
  expect(memory).toEqual({ used: 350, total: 1000 });
  expect(swap).toBeUndefined();
});

test("the worst pressure wins, and an empty sample has none", () => {
  const { pressure, cpu, memory } = summaryOf(
    sample([
      [
        "some",
        undefined,
        [
          ["cpu", 2],
          ["io", 12],
          ["memory", 0],
        ],
      ],
    ]),
  );
  expect(worstPressure(pressure)).toEqual(["io", 12]);
  expect(cpu).toBeUndefined();
  expect(memory).toBeUndefined();
  expect(worstPressure(new Map())).toBeUndefined();
});

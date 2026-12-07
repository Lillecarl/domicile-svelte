import type { Sample } from "./metrics";

/** An amount used of a total, in bytes. */
export type Used = { used: number; total: number };

/** What the bar shows of one sample. */
export type Summary = {
  /** Busy CPU time, as a percent of all of it; I/O wait counts as idle, as in htop. */
  cpu: number | undefined;
  /** Memory in use by processes and shared memory: no cache, no buffers. */
  memory: Used | undefined;
  swap: Used | undefined;
  /** The percent of time some task stalled, by resource (cpu, memory, io). */
  pressure: ReadonlyMap<string, number>;
};

const BUSY = ["user", "nice", "system", "interrupts", "guest", "steal"];

const sum = (values: ReadonlyMap<string, number> | undefined, series: readonly string[]) =>
  series.reduce((total, each) => total + (values?.get(each) ?? 0), 0);

export const summaryOf = (sample: Sample): Summary => {
  const cpu = sample.get("cpu")?.values;
  const memory = sample.get("memory");
  const swap = sample.get("swap");
  return {
    cpu: cpu === undefined ? undefined : Math.min(100, sum(cpu, BUSY)),
    memory:
      memory?.chart.max === undefined
        ? undefined
        : { used: sum(memory.values, ["used", "shared"]), total: memory.chart.max },
    swap:
      swap?.chart.max === undefined || swap.chart.max === 0
        ? undefined
        : { used: sum(swap.values, ["used"]), total: swap.chart.max },
    pressure: sample.get("some")?.values ?? new Map(),
  };
};

/** The resource that stalls most, and how much; `undefined` when none reports. */
export const worstPressure = (pressure: ReadonlyMap<string, number>): [string, number] | undefined =>
  [...pressure].reduce<[string, number] | undefined>(
    (worst, each) => (worst === undefined || each[1] > worst[1] ? each : worst),
    undefined,
  );

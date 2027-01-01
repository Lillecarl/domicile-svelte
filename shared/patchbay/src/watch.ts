import type { Processes } from "@domicile-desktop/sdk/desktop/processes";
import type { Subprocess } from "@domicile-desktop/sdk/system";
import { Timers } from "@domicile-svelte/svelte";

import { nothingPending, split } from "./batches";
import { applied, type Graph, graphOf, type Objects } from "./graph";

/** How long to wait before starting `pw-dump` again after it ends; twice as long each time it says nothing. */
const RETRY_MS = 5000;
const RETRY_AT_MOST_MS = 5 * 60_000;

/** What the watch knows: the graph, or why it has none. */
export type Seen = { graph: Graph } | { problem: string };

/** What PipeWire has, or why that is not known. */
export type SeenObjects = { objects: Objects } | { problem: string };

/** {@link watchObjects}, as the graph they make. */
export const watchGraph = (processes: Pick<Processes, "spawn">, report: (seen: Seen) => void): (() => void) =>
  watchObjects(processes, (seen) => report("objects" in seen ? { graph: graphOf(seen.objects) } : seen));

/**
 * Hold `pw-dump --monitor` open and report PipeWire's objects after each
 * batch of changes. It speaks PipeWire's own protocol, so it sees what pulse
 * does not: MIDI, video and every port. Ended or failed, it starts again.
 * Returns the stop.
 */
export const watchObjects = (
  processes: Pick<Processes, "spawn">,
  report: (seen: SeenObjects) => void,
): (() => void) => {
  let stopped = false;
  let wait = RETRY_MS;
  let child: Subprocess | undefined;
  const timers = new Timers();

  const again = (problem: string) => {
    child = undefined;
    if (stopped) return;
    report({ problem });
    timers.after(wait, () => void start());
    wait = Math.min(wait * 2, RETRY_AT_MOST_MS);
  };

  const start = async () => {
    const spawned = await processes.spawn(["pw-dump", "--monitor", "--no-colors"]);
    const running = spawned.match({
      Ok: (child): Subprocess | undefined => child,
      Err: (error) => {
        again(`pw-dump did not start: ${error.message}`);
        return undefined;
      },
    });
    if (running === undefined) return;
    if (stopped) {
      running.kill();
      return;
    }
    child = running;
    let objects: Objects = new Map();
    let pending = nothingPending;
    const decoder = new TextDecoder();
    const reader = running.stdout.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const read = split(pending, decoder.decode(value, { stream: true }));
      pending = read.pending;
      if (read.values.length === 0) continue;
      for (const text of read.values) {
        try {
          objects = applied(objects, JSON.parse(text));
        } catch {
          // A batch that is not JSON changes nothing; the next one still counts.
        }
      }
      wait = RETRY_MS;
      if (!stopped) report({ objects });
    }
    again("pw-dump ended; starting it again");
  };

  void start();
  return () => {
    stopped = true;
    timers.end();
    child?.kill();
  };
};

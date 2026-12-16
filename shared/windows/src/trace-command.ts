/**
 * The shell command `trace`, for any shell with the window layout: records
 * every frame the layout draws, with its events, for scripts/trace.py.
 */

import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import type { CommandRan } from "@domicile-desktop/sdk/shell-command";
import type { Command } from "@domicile-svelte/svelte/commands";

import type { FrameTrace } from "./frame-trace";

export const traceCommand = (
  trace: Pick<FrameTrace, "on" | "start" | "mark" | "still" | "stop">,
  files: Pick<Files, "write">,
): Command => ({
  usage: "trace start [<seconds>]|mark <label>|still [<frames>]|stop <file>",
  description:
    "Record every frame the layout draws, with its events, and write it to a file as JSON lines for scripts/trace.py.",
  run: async ([verb, ...rest]) => {
    if (verb === "start") {
      const seconds = rest[0] === undefined ? undefined : Number(rest[0]);
      if (seconds !== undefined && !(seconds > 0)) {
        return Err("trace start takes a number of seconds");
      }
      trace.start(rest.slice(1).join(" "), seconds);
      return Ok({ output: JSON.stringify({ started: true }) });
    }
    if (verb === "mark") {
      trace.mark(rest.join(" "));
      return Ok("ran");
    }
    if (verb === "still") {
      if (!trace.on) {
        return Err("no trace runs");
      }
      const frames = rest[0] === undefined ? undefined : Number(rest[0]);
      return Ok({ output: JSON.stringify({ stillAfterMs: await trace.still(frames) }) });
    }
    if (verb === "stop" && rest.length === 1 && rest[0] !== undefined) {
      const path = rest[0];
      const { text, ...summary } = trace.stop();
      const written = await files.write(path, text);
      return written.match({
        Ok: (): Result<CommandRan, string> => Ok({ output: JSON.stringify({ path, ...summary }) }),
        Err: (error) => Err(`could not write ${path}: ${error.message}`),
      });
    }
    return Err("trace takes start [<seconds>], mark <label>, still [<frames>] or stop <file>");
  },
});

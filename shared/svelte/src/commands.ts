/**
 * `domicile send-shell <command>...`: a shell's actions by name, for scripts,
 * gestures, agents and testing without the keyboard.
 */

import { Err, type Result } from "@cprussin/option-result";
import type { Domicile } from "@domicile-desktop/sdk/shell";
import type { CommandRan, ShellBinding, ShellCommand, ShellCommandHelp } from "@domicile-desktop/sdk/shell-command";

/** One command a shell serves. */
export type Command = {
  usage: string;
  description: string;
  run: (args: readonly string[]) => Result<CommandRan, string> | Promise<Result<CommandRan, string>>;
  /**
   * What it does when agent seat `agent` sends it, on the agent's own desk.
   * A command without one acts on the user's desk, so an agent's is refused.
   */
  forAgent?: (args: readonly string[], agent: string) => Result<CommandRan, string>;
};

// An agent's command reaches this page once a command is marked `agent`,
// whatever its words: only `forAgent` may run it, never the user's `run`.
export const runWords = async (
  commands: Readonly<Record<string, Command>>,
  [name, ...args]: readonly string[],
  agent: string | undefined,
): Promise<Result<CommandRan, string>> => {
  const command = name === undefined ? undefined : commands[name];
  if (command === undefined) {
    return Err(`unknown command: ${name ?? ""}`);
  }
  if (agent === undefined) {
    return command.run(args);
  }
  return command.forAgent === undefined
    ? Err(`${name} acts on the user's desk, so an agent can't run it`)
    : command.forAgent(args, agent);
};

/** `commands` as `domicile list-shell-commands` prints them. */
export const helpOf = (commands: Readonly<Record<string, Command>>): ShellCommandHelp[] =>
  Object.values(commands).map(({ usage, description, forAgent }) => ({
    usage,
    description,
    ...(forAgent === undefined ? {} : { agent: true }),
  }));

/**
 * Serve `commands` to `domicile send-shell`, answering each with its result,
 * until the returned stop is called. Return it from an `$effect`.
 */
export const serveCommands = (
  shell: Domicile["shell"],
  commands: Readonly<Record<string, Command>>,
  bindings: readonly ShellBinding[] = [],
): (() => void) => {
  let stopped = false;
  let stop = () => {};
  const answer = ({ words, agent, sent }: ShellCommand) =>
    runWords(commands, words, agent)
      .then((result) => shell.answer(sent, result))
      .then((answered) =>
        answered.match({ Ok: () => undefined, Err: (error) => console.error("[shell] answer", error) }),
      )
      .catch((error: unknown) => console.error("[shell] answer", error));
  const hear = async (items: ReadableStream<ShellCommand>) => {
    const reader = items.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      void answer(value);
    }
  };
  shell
    .commands(helpOf(commands), bindings)
    .then((listening) =>
      listening.match({
        Ok: ({ items, stop: end }) => {
          // Stopped while the desk was still answering: nothing may listen on.
          if (stopped) {
            end();
            return;
          }
          stop = end;
          hear(items).catch((error: unknown) => console.error("[shell] commands", error));
        },
        Err: (error) => console.error("[shell] commands", error),
      }),
    )
    .catch((error: unknown) => console.error("[shell] commands", error));
  return () => {
    stopped = true;
    stop();
  };
};

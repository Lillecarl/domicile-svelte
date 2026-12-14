import { Ok, type Result } from "@cprussin/option-result";
import type { Domicile } from "@domicile-desktop/sdk/shell";
import type { CommandRan, ShellCommand } from "@domicile-desktop/sdk/shell-command";
import { expect, test } from "bun:test";

import { type Command, helpOf, runWords, serveCommands } from "./commands";

const echo: Command = {
  usage: "echo <words>",
  description: "Says its words.",
  run: (args) => Ok({ output: args.join(" ") }),
};
const here: Command = { ...echo, usage: "here", forAgent: () => Ok("ran") };

const command = (sent: number, words: string[]): ShellCommand => ({
  words,
  sent,
  window: undefined,
  agent: undefined,
  complete: false,
});

const fakeShell = () => {
  let push: (command: ShellCommand) => void = () => {};
  let listen: () => void = () => {};
  const listening = new Promise<void>((resolve) => (listen = resolve));
  const stops: string[] = [];
  const answers: [number, Result<CommandRan, string>][] = [];
  const shell = {
    commands: async () => {
      await listening;
      const items = new ReadableStream<ShellCommand>({ start: (controller) => (push = (c) => controller.enqueue(c)) });
      return Ok({ items, stop: () => stops.push("stop") });
    },
    answer: async (sent: number, ran: Result<CommandRan, string>) => {
      answers.push([sent, ran]);
      return Ok("set");
    },
  } as unknown as Domicile["shell"];
  return { shell, listen, push: (c: ShellCommand) => push(c), stops, answers };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("each command runs and is answered with its result", async () => {
  const fake = fakeShell();
  const stop = serveCommands(fake.shell, { echo });
  fake.listen();
  await settle();
  fake.push(command(7, ["echo", "focus", "left"]));
  await settle();
  expect(fake.answers).toEqual([[7, Ok({ output: "focus left" })]]);
  stop();
  expect(fake.stops).toEqual(["stop"]);
});

test("a stop before the desk listens still ends the listening", async () => {
  const fake = fakeShell();
  const stop = serveCommands(fake.shell, { echo });
  stop();
  fake.listen();
  await settle();
  expect(fake.stops).toEqual(["stop"]);
});

test("an unknown command is an error", async () => {
  expect((await runWords({ echo }, ["fly"], undefined)).isErr()).toBe(true);
});

test("an agent runs only what has forAgent", async () => {
  expect((await runWords({ echo, here }, ["echo", "hi"], "agent-1")).isErr()).toBe(true);
  expect((await runWords({ echo, here }, ["here"], "agent-1")).isOk()).toBe(true);
});

test("help marks the commands an agent may run", () => {
  expect(helpOf({ echo, here })).toEqual([
    { usage: "echo <words>", description: "Says its words." },
    { usage: "here", description: "Says its words.", agent: true },
  ]);
});

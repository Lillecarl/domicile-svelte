import { expect, test } from "bun:test";

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";

import { commandsOf, runWords } from "./commands";

const toggled: string[] = [];
const commands = commandsOf({
  domicile: { displays: {} } as Domicile,
  layout: () => undefined,
  screens: () => [{ name: "DP-1" }],
  toggleLauncher: () => toggled.push("launcher"),
  panel: (name) => ({ toggle: () => toggled.push(name) }),
  media: () => ({
    playPause: () => toggled.push("play-pause"),
    next: () => toggled.push("next"),
    previous: () => toggled.push("previous"),
  }),
  setLetGoAfter: () => undefined,
  setSettle: () => undefined,
});

test("an unknown command is refused", async () => {
  expect((await runWords(commands, ["fly"], undefined)).isErr()).toBe(true);
});

test("an agent runs only what acts on its own desk", async () => {
  expect((await runWords(commands, ["close"], "agent-1")).isErr()).toBe(true);
  expect((await runWords(commands, ["workspace", "9"], "agent-1")).isOk()).toBe(true);
});

test("a command checks its words", async () => {
  expect((await runWords(commands, ["focus-screen", "DP-1"], undefined)).isOk()).toBe(true);
  expect((await runWords(commands, ["focus-screen", "DP-9"], undefined)).isErr()).toBe(true);
  expect((await runWords(commands, ["settle-ms", "soon"], undefined)).isErr()).toBe(true);
});

test("panels and the launcher toggle", async () => {
  await runWords(commands, ["launcher"], undefined);
  await runWords(commands, ["night-light"], undefined);
  await runWords(commands, ["media", "next"], undefined);
  expect(toggled).toEqual(["launcher", "nightLight", "next"]);
  expect((await runWords(commands, ["media", "stop"], undefined)).isErr()).toBe(true);
});

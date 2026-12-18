import { Ok } from "@cprussin/option-result";
import { expect, test } from "bun:test";

import { runWords } from "@domicile-svelte/svelte/commands";

import { commandsOf, type PhoneDesk } from "./commands";

const deskOf = () => {
  const did: string[] = [];
  const desk: PhoneDesk = {
    home: () => did.push("home"),
    back: () => did.push("back"),
    recents: () => did.push("recents"),
    drawer: (open) => did.push(`drawer ${open}`),
    shade: (open) => did.push(`shade ${open}`),
    keypad: (open) => did.push(`keypad ${open}`),
    extensions: (open) => did.push(`extensions ${open}`),
    power: () => did.push("power"),
    record: () => did.push("record"),
    closeAll: () => did.push("close-all"),
    focus: (side) => did.push(`focus ${side}`),
    state: () => ({ home: true }),
  };
  return { did, commands: commandsOf(desk) };
};

test("each command does its action", async () => {
  const { did, commands } = deskOf();
  for (const words of [
    ["home"],
    ["back"],
    ["recents"],
    ["drawer", "open"],
    ["shade", "close"],
    ["keypad", "open"],
    ["extensions", "close"],
    ["focus", "left"],
    ["record"],
  ]) {
    expect((await runWords(commands, words, undefined)).isOk()).toBe(true);
  }
  expect(did).toEqual([
    "home",
    "back",
    "recents",
    "drawer true",
    "shade false",
    "keypad true",
    "extensions false",
    "focus left",
    "record",
  ]);
});

test("a wrong word is an error and does nothing", async () => {
  const { did, commands } = deskOf();
  expect((await runWords(commands, ["shade", "half"], undefined)).isErr()).toBe(true);
  expect((await runWords(commands, ["focus", "up"], undefined)).isErr()).toBe(true);
  expect(did).toEqual([]);
});

test("state prints JSON", async () => {
  const { commands } = deskOf();
  const result = await runWords(commands, ["state"], undefined);
  expect(result).toEqual(Ok({ output: '{"home":true}' }));
});

test("an agent runs none of them: each acts on the user's phone", async () => {
  const { did, commands } = deskOf();
  expect((await runWords(commands, ["home"], "agent-1")).isErr()).toBe(true);
  expect(did).toEqual([]);
});

import { Err } from "@cprussin/option-result";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import {
  FakeModem,
  loadMessages,
  memoryFiles,
  type MemoryFiles,
  messagesOf,
  readModem,
  saveReceived,
} from "@domicile-svelte/modem";
import { expect, test } from "bun:test";

import { Inbox } from "./inbox.svelte";

const FRIEND = "+46700000001";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const logged = async (files: MemoryFiles) => (await loadMessages(files)).unwrapOr([]).map(({ text }) => text);

test("texts from the modem and from the shell's file join the log once each, a reply between them too", async () => {
  const modem = new FakeModem({ step: 1 });
  const files = memoryFiles();
  modem.receive(FRIEND, "before");
  const { texts } = (await readModem(modem)).unwrapOr(undefined as never);
  const kept = messagesOf(texts, new Date());
  await saveReceived(files, kept);
  const inbox = new Inbox({ bus: modem, files });
  const stop = inbox.start();
  await wait(20);
  expect(await logged(files)).toEqual(["before"]);

  const reply = inbox.send(FRIEND, "yes");
  await saveReceived(files, [...kept, { ...kept[0]!, id: "in:later", text: "later" }]);
  await reply;
  await wait(20);
  expect((await logged(files)).sort()).toEqual(["before", "later", "yes"]);
  stop();
});

test("a text leaves the modem only once the log is on the disk", async () => {
  const modem = new FakeModem({ step: 1 });
  const disk = memoryFiles();
  let full = true;
  const write: MemoryFiles["write"] = async (path, data) =>
    full ? Err({ kind: SystemErrorKind.Other, message: "full" }) : disk.write(path, data);
  const inbox = new Inbox({ bus: modem, files: { ...disk, write } });
  const stop = inbox.start();
  await wait(20);
  modem.receive(FRIEND, "first");
  await wait(20);
  // The next news from the modem finds the text in the log of the open app alone.
  modem.receive(FRIEND, "second");
  await wait(20);
  const held = async () => (await readModem(modem)).unwrapOr(undefined as never).texts.map(({ text }) => text);
  expect(await held()).toEqual(["first", "second"]);
  full = false;
  modem.receive(FRIEND, "third");
  await wait(20);
  expect(await logged(disk)).toEqual(["first", "second", "third"]);
  expect(await held()).toEqual([]);
  stop();
});

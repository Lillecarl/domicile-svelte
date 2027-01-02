import { Err } from "@cprussin/option-result";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import {
  FakeModem,
  loadMessages,
  loadReceived,
  memoryFiles,
  MESSAGES,
  type MemoryFiles,
  readAll,
  readModem,
  RECEIVED,
  saveMessages,
  numberKey,
} from "@domicile-svelte/modem";
import { expect, test } from "bun:test";
import { flushSync } from "svelte";

import { settle } from "./rotation-fixture";
import { textStore } from "./text-store.svelte";

const FRIEND = "+46700000001";

/** An open phone with `seed` on its disk; `refuse` names the file that no write reaches. */
const phone = (seed: Record<string, string> = {}) => {
  const modem = new FakeModem({ step: 5 });
  const disk = memoryFiles(seed);
  let refuse: string | undefined;
  const files: MemoryFiles = {
    ...disk,
    write: async (path, data) =>
      path === refuse ? Err({ kind: SystemErrorKind.Other, message: "full" }) : disk.write(path, data),
  };
  const session = { locked: false, on: () => () => undefined };
  let store: ReturnType<typeof textStore> | undefined;
  const stop = $effect.root(() => {
    store = textStore({ dbus: modem, files, session } as never);
  });
  flushSync();
  const snapshot = async () => (await readModem(modem)).unwrapOr(undefined as never);
  return {
    modem,
    disk,
    stop,
    snapshot,
    refuse: (path: string | undefined) => (refuse = path),
    read: async () => {
      store?.read(await snapshot());
      await settle();
    },
    unread: () => store?.unread,
    held: async () => (await snapshot()).texts.map(({ text }) => text),
    kept: async () => (await loadReceived(disk)).unwrapOr([]).map(({ text }) => text),
  };
};

test("a text is kept and leaves the modem, and Messages takes it over", async () => {
  const { modem, disk, read, unread, held, kept, stop } = phone();
  modem.receive(FRIEND, "are you there");
  await read();
  expect(await kept()).toEqual(["are you there"]);
  expect(await held()).toEqual([]);
  expect(unread()).toBe(1);

  const entries = (await loadReceived(disk)).unwrapOr([]);
  await saveMessages(disk, entries);
  await settle();
  expect(await kept()).toEqual([]);
  expect(unread()).toBe(1);
  await saveMessages(disk, readAll(entries, numberKey(FRIEND)));
  await settle();
  expect(unread()).toBe(0);
  stop();
});

test("a text that no write reaches stays on the modem until one does", async () => {
  const { modem, read, held, kept, refuse, stop } = phone();
  modem.receive(FRIEND, "are you there");
  refuse(RECEIVED);
  await read();
  expect(await held()).toEqual(["are you there"]);
  refuse(undefined);
  await read();
  expect(await kept()).toEqual(["are you there"]);
  expect(await held()).toEqual([]);
  stop();
});

test("a log that cannot be read is left alone, and so is the text, until it can", async () => {
  for (const broken of [RECEIVED, MESSAGES]) {
    const { modem, disk, read, held, unread, stop } = phone({ [broken]: "[{" });
    modem.receive(FRIEND, "are you there");
    await read();
    expect(await held()).toEqual(["are you there"]);
    expect((await disk.readText(broken)).unwrapOr("")).toBe("[{");
    // A file read half written: the write's end tells, with no news from the modem.
    await disk.write(broken, "[]");
    if (broken === RECEIVED) await disk.write(MESSAGES, "[]");
    await settle();
    expect(await held()).toEqual([]);
    expect(unread()).toBe(1);
    stop();
  }
});

test("a text that Messages logged by itself is not kept again", async () => {
  const { modem, disk, read, kept, snapshot, unread, stop } = phone();
  modem.receive(FRIEND, "are you there");
  await read();
  const logged = readAll((await loadReceived(disk)).unwrapOr([]), numberKey(FRIEND));
  await saveMessages(disk, logged);
  await settle();
  const again = await snapshot();
  expect(again.texts).toEqual([]);
  await read();
  expect(await kept()).toEqual([]);
  expect((await loadMessages(disk)).unwrapOr([])).toHaveLength(1);
  expect(unread()).toBe(0);
  stop();
});

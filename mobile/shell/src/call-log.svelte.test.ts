import { CallOutcome, FakeModem, loadCalls, memoryFiles, readCalls } from "@domicile-svelte/modem";
import { beforeEach, expect, test } from "bun:test";
import { flushSync } from "svelte";

import { callLog, UNLOGGED } from "./call-log.svelte";
import { settle } from "./rotation-fixture";

beforeEach(() => localStorage.clear());

/** A phone whose lock and Phone window a test sets. */
const phone = () => {
  const modem = new FakeModem({ step: 5 });
  const files = memoryFiles();
  const session = { locked: true, on: (_: string, fn: () => void) => ((changed = fn), () => undefined) };
  let changed: () => void = () => undefined;
  let open = false;
  let log: ReturnType<typeof callLog> | undefined;
  const stop = $effect.root(() => {
    log = callLog({ dbus: modem, files, session } as never, localStorage, () => open);
  });
  flushSync();
  const calls = async () => (await readCalls(modem)).unwrapOr([]);
  const read = async () => {
    log?.read(await calls());
    await settle();
  };
  return {
    modem,
    calls,
    read,
    stop,
    hungUp: async () => log?.hungUp((await calls())[0]!),
    show: () => (open = true),
    unlock: async () => {
      session.locked = false;
      changed();
      await settle();
    },
    logged: async () => (await loadCalls(files)).unwrapOr([]).map(({ number, outcome }) => [number, outcome]),
  };
};

test("a call missed on the locked phone is logged at the unlock, and the modem forgets it", async () => {
  const { modem, read, unlock, logged, calls, stop } = phone();
  const path = modem.ring("+46700000001");
  await read();
  modem.farHangup(path);
  await read();
  expect(await logged()).toEqual([]);
  expect(localStorage.getItem(UNLOGGED)).toContain("+46700000001");
  await unlock();
  expect(await logged()).toEqual([["+46700000001", CallOutcome.Missed]]);
  expect(localStorage.getItem(UNLOGGED)).toBeNull();
  expect(await calls()).toEqual([]);
  stop();
});

test("a call declined on the lock screen is declined", async () => {
  const { modem, read, unlock, logged, hungUp, stop } = phone();
  const path = modem.ring("+46700000001");
  await read();
  await hungUp();
  modem.farHangup(path);
  await read();
  await unlock();
  expect(await logged()).toEqual([["+46700000001", CallOutcome.Declined]]);
  stop();
});

test("unlocked, the shell logs only what no Phone window does", async () => {
  const { modem, read, unlock, logged, show, stop } = phone();
  await unlock();
  const alone = modem.ring("+46700000001");
  await read();
  modem.farHangup(alone);
  await read();
  show();
  const followed = modem.ring("+46700000002");
  await read();
  modem.farHangup(followed);
  await read();
  expect(await logged()).toEqual([["+46700000001", CallOutcome.Missed]]);
  stop();
});

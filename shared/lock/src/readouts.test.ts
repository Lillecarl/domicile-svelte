import { afterEach, expect, spyOn, test } from "bun:test";

import { Err, Ok } from "@cprussin/option-result";
import { wireLockReadout } from "@domicile-desktop/sdk/lock-readout";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { LOCK_READOUTS, sendLockReadouts } from "./readouts";

const logged = spyOn(console, "error").mockImplementation(() => undefined);
afterEach(() => logged.mockClear());

// The fixture is domicile's platform/core/protocol/wire/lock-screen-readout-lists.jsonl,
// the lists its system libraries export, which its host tests check. The lock
// screen shows no media, so system-media's list stays out.
const LIBRARIES = new Set(["system-battery", "system-backlight", "system-audio", "system-bluetooth"]);

test("the list is what domicile's battery, backlight, audio and bluetooth libraries export", async () => {
  const lists = await Bun.file(new URL("lock-screen-readout-lists.jsonl", import.meta.url)).text();
  const exported = lists
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { library: string; readouts: unknown[] })
    .filter(({ library }) => LIBRARIES.has(library))
    .flatMap(({ readouts }) => readouts);
  expect(LOCK_READOUTS.map(wireLockReadout)).toEqual(exported);
});

test("a refusal while locked keeps the list sent before, and is no failure", async () => {
  sendLockReadouts({
    setLockReadouts: () => Promise.resolve(Err({ kind: SystemErrorKind.Locked, message: "locked" })),
  });
  await Bun.sleep(0);
  expect(logged).not.toHaveBeenCalled();
});

test("any other refusal is logged", async () => {
  sendLockReadouts({
    setLockReadouts: () => Promise.resolve(Err({ kind: SystemErrorKind.InvalidInput, message: "too many entries" })),
  });
  await Bun.sleep(0);
  expect(logged).toHaveBeenCalledTimes(1);
});

test("an engine without the call keeps its own list, quietly", async () => {
  sendLockReadouts({});
  await Bun.sleep(0);
  expect(logged).not.toHaveBeenCalled();
});

test("a list taken is quiet", async () => {
  sendLockReadouts({ setLockReadouts: () => Promise.resolve(Ok("set" as const)) });
  await Bun.sleep(0);
  expect(logged).not.toHaveBeenCalled();
});

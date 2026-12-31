import { Err, Ok } from "@cprussin/option-result";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { expect, test } from "bun:test";
import { flushSync } from "svelte";

import { installedSource } from "./apps.svelte";

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test("apps that a locked desk refused are read once it unlocks, and not at each unlock", async () => {
  let changed: () => void = () => undefined;
  const session = { locked: true, on: (_: string, fn: () => void) => ((changed = fn), () => undefined) };
  let reads = 0;
  const refused = async () =>
    Err({ kind: session.locked ? SystemErrorKind.Locked : SystemErrorKind.Other, message: "no" });
  const nothing = new Proxy({}, { get: () => refused });
  const installed = async () => {
    reads += 1;
    return session.locked ? await refused() : Ok([]);
  };
  const domicile = { session, apps: { installed }, processes: nothing, files: nothing, dbus: nothing };
  const lock = async (locked: boolean) => {
    session.locked = locked;
    changed();
    await settle();
  };
  const stop = $effect.root(() => installedSource(domicile as never).reload());
  flushSync();
  await settle();
  expect(reads).toBe(1);
  await lock(false);
  expect(reads).toBe(2);
  await lock(true);
  await lock(false);
  expect(reads).toBe(2);
  stop();
});

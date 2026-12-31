import { expect, test } from "bun:test";

import { whileUnlocked } from "./while-unlocked";

test("watches only while the desk is unlocked, and once at a time", () => {
  const did: string[] = [];
  let changed = () => undefined as void;
  const session = {
    locked: undefined as boolean | undefined,
    on: (_event: string, heard: () => void) => {
      changed = heard;
      return () => void did.push("deaf");
    },
  };
  const stop = whileUnlocked<number>(session as never, (on) => {
    did.push("start");
    on(1);
    return () => void did.push("stop");
  })((value) => did.push(`value ${value}`));
  const lock = (locked: boolean) => {
    session.locked = locked;
    changed();
  };
  lock(false);
  expect(did).toEqual(["start", "value 1"]);
  lock(true);
  lock(true);
  expect(did.splice(0)).toEqual(["start", "value 1", "stop"]);
  lock(false);
  stop();
  expect(did).toEqual(["start", "value 1", "deaf", "stop"]);
});

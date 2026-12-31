import { Ok } from "@cprussin/option-result";
import { expect, test } from "bun:test";

import { notice, notify } from "./notify";

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

const service = () => {
  const calls: [string, unknown][] = [];
  let next = 7;
  const dbus = {
    call: async ({ member, body }: { member: string; body: unknown[] }) => {
      await settle();
      calls.push([member, member === "Notify" ? body[3] : body[0]]);
      return Ok({ body: member === "Notify" ? [next++] : [] });
    },
  };
  return { dbus: dbus as never, calls };
};
const what = { app: "Network", icon: "", summary: "Sign in to Cafe", body: "" };

test("a notification answers its id", async () => {
  expect(await notify(service().dbus, what)).toBe(7);
});

test("a close right after the post still takes the notification away", async () => {
  const { dbus, calls } = service();
  const one = notice(dbus);
  one.post(what);
  one.close();
  await settle();
  await settle();
  await settle();
  expect(calls).toEqual([
    ["Notify", "Sign in to Cafe"],
    ["CloseNotification", 7],
  ]);
  expect(one.is(7)).toBe(false);
});

test("a second post takes the place of the first", async () => {
  const { dbus, calls } = service();
  const one = notice(dbus);
  one.post(what);
  one.post({ ...what, summary: "Sign in to Train" });
  for (let step = 0; step < 5; step++) await settle();
  expect(calls.map(([member]) => member)).toEqual(["Notify", "CloseNotification", "Notify"]);
  expect(one.is(8)).toBe(true);
});

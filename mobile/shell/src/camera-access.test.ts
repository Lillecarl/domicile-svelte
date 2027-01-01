import { expect, test } from "bun:test";

import { Ok } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";

import { answerOf, setCameraAccess } from "./camera-access";

const DATA = { signature: "y", value: 0 };

test("the answer is the one for apps outside a sandbox", () => {
  expect(answerOf([{ "": ["yes"] }, DATA])).toBe(true);
  expect(answerOf([{ "": ["no"], "org.example.App": ["yes"] }, DATA])).toBe(false);
});

test("no answer before the portal asked, or where it asks each time", () => {
  expect(answerOf([{}, DATA])).toBeUndefined();
  expect(answerOf([{ "org.example.App": ["no"] }, DATA])).toBeUndefined();
  expect(answerOf([{ "": ["ask"] }, DATA])).toBeUndefined();
  expect(answerOf([])).toBeUndefined();
});

test("an answer is stored as the portal stores its own", async () => {
  const calls: unknown[] = [];
  const dbus = {
    call: async ({ member, signature, body }: { member: string; signature: string; body: unknown[] }) => {
      calls.push([member, signature, body]);
      return Ok({ body: [] });
    },
  } as unknown as Pick<Dbus, "call">;
  await setCameraAccess(dbus, true);
  await setCameraAccess(dbus, false);
  expect(calls).toEqual([
    ["SetPermission", "sbssas", ["devices", true, "camera", "", ["yes"]]],
    ["SetPermission", "sbssas", ["devices", true, "camera", "", ["no"]]],
  ]);
});

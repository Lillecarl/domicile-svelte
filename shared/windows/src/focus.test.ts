import { expect, test } from "bun:test";

import { FakeDomicileHost } from "@domicile-desktop/sdk/fake-host";

import { focusNewWindows } from "./focus";

const focused = (fake: FakeDomicileHost) =>
  fake.calls.filter(([name]) => name === "focusApp").map(([, appId]) => appId);

test("a window that opens takes the keyboard", () => {
  const fake = new FakeDomicileHost();
  const stop = focusNewWindows(fake.domicile.windows);
  fake.appear("term");
  expect(focused(fake)).toEqual(["term"]);
  stop();
});

test("a window open before the shell started keeps the keyboard where it is", () => {
  // After a reload the compositor tells the page of every open window again,
  // one by one: focusing each hands the keyboard to the last.
  const fake = new FakeDomicileHost();
  const stop = focusNewWindows(fake.domicile.windows);
  fake.appear("term", { alreadyOpen: true });
  fake.appear("agents", { alreadyOpen: true, heldBy: "agent-1" });
  expect(focused(fake)).toEqual([]);
  stop();
});

test("a window an agent started is the agent's", () => {
  const fake = new FakeDomicileHost();
  const stop = focusNewWindows(fake.domicile.windows);
  fake.appear("smoke", { heldBy: "agent-1" });
  expect(focused(fake)).toEqual([]);
  stop();
});

import { expect, test } from "bun:test";

import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { focusNewWindows } from "./focus";

const focused = (fake: FakeDesktop) => fake.calls.flatMap((call) => (call[0] === "windows.focus" ? [call[1]] : []));

test("a window that opens takes the keyboard", () => {
  const fake = new FakeDesktop();
  const stop = focusNewWindows(fake.domicile.windows);
  fake.appear("term");
  expect(focused(fake)).toEqual(["term"]);
  stop();
});

test("a window open before the shell started keeps the keyboard where it is", () => {
  // After a reload the compositor tells the page of every open window again,
  // one by one: focusing each hands the keyboard to the last.
  const fake = new FakeDesktop();
  const stop = focusNewWindows(fake.domicile.windows);
  fake.appear("term", { alreadyOpen: true });
  fake.appear("agents", { alreadyOpen: true, heldBy: "agent-1" });
  expect(focused(fake)).toEqual([]);
  stop();
});

// Waydroid closes an Android app's window as the shell hides it, and opens a new one.
test("a window that replaces one the user left does not take the keyboard", () => {
  const fake = new FakeDesktop();
  let clock = 0;
  const stop = focusNewWindows(fake.domicile.windows, () => clock);
  fake.appear("app-1", { desktopId: "waydroid.bank" });
  fake.set({ windows: { focused: "app-1" } });
  clock = 100;
  fake.set({ windows: { focused: undefined } });
  clock = 700;
  fake.close("app-1");
  fake.appear("app-2", { desktopId: "waydroid.bank" });
  clock = 800;
  fake.close("app-2");
  fake.appear("app-3", { desktopId: "waydroid.bank" });
  expect(focused(fake)).toEqual(["app-1"]);
  stop();
});

test("a window that replaces the focused one takes the keyboard", () => {
  const fake = new FakeDesktop();
  let clock = 0;
  const stop = focusNewWindows(fake.domicile.windows, () => clock);
  fake.appear("app-1", { desktopId: "waydroid.bank" });
  fake.set({ windows: { focused: "app-1" } });
  clock = 500;
  // The keyboard leaves as the window closes, before the list says so.
  fake.set({ windows: { focused: undefined } });
  clock = 510;
  fake.close("app-1");
  fake.appear("app-2", { desktopId: "waydroid.bank" });
  expect(focused(fake)).toEqual(["app-1", "app-2"]);
  stop();
});

test("an app opened again later takes the keyboard", () => {
  const fake = new FakeDesktop();
  let clock = 0;
  const stop = focusNewWindows(fake.domicile.windows, () => clock);
  fake.appear("app-1", { desktopId: "waydroid.bank" });
  fake.set({ windows: { focused: undefined } });
  fake.close("app-1");
  clock = 5000;
  fake.appear("app-2", { desktopId: "waydroid.bank" });
  expect(focused(fake)).toEqual(["app-1", "app-2"]);
  stop();
});

test("a window an agent started is the agent's", () => {
  const fake = new FakeDesktop();
  const stop = focusNewWindows(fake.domicile.windows);
  fake.appear("smoke", { heldBy: "agent-1" });
  expect(focused(fake)).toEqual([]);
  stop();
});

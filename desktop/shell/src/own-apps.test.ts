import { expect, test } from "bun:test";

import type { BrowserProfile } from "@domicile-desktop/sdk/desktop/browser";

import { browserApps, OWN_APPS, ownApp, temporaryPartition } from "./own-apps";

const profile = (id: string, name: string, isPrivate = false): BrowserProfile => ({
  id,
  name,
  color: "#000000",
  isPrivate,
  isDefault: id === "personal",
  isDefaultPrivate: isPrivate,
  pinnedSites: [],
  configSites: [],
  extensions: [],
  enabledExtensions: [],
  lockedExtensions: [],
});

test("every own app has a kind of its own", () => {
  expect(new Set(OWN_APPS.map(({ kind }) => kind)).size).toBe(OWN_APPS.length);
  expect(ownApp("files")?.name).toBe("Files");
  expect(ownApp("nothing")).toBeUndefined();
});

test("each profile gets a row, named when there are several, and a temporary window follows", () => {
  const opened: string[] = [];
  const rows = browserApps(
    [profile("personal", "Personal"), profile("work", "Work"), profile("private", "Private", true)],
    { inProfile: (id) => opened.push(id), temporary: () => opened.push("temporary") },
    undefined,
  );
  expect(rows.map(({ name }) => name)).toEqual([
    "Browser window — Personal",
    "Browser window — Work",
    "Private browser window",
    "Temporary browser window",
  ]);
  for (const row of rows) {
    row.run();
  }
  expect(opened).toEqual(["personal", "work", "private", "temporary"]);
});

test("before the profiles are known only the temporary window is offered", () => {
  const rows = browserApps(undefined, { inProfile: () => undefined, temporary: () => undefined }, undefined);
  expect(rows.map(({ key }) => key)).toEqual(["browser-temporary"]);
});

test("a temporary partition is kept in memory, never on disk", () => {
  expect(temporaryPartition("abc")).toBe("temporary-abc");
  expect(temporaryPartition("abc").startsWith("persist:")).toBe(false);
});

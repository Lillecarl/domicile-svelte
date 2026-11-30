import { describe, expect, test } from "bun:test";

import {
  type Entry,
  freeName,
  isName,
  joined,
  listed,
  nameOf,
  parentOf,
  pasteArgvs,
  renameArgv,
  shown,
  sizeText,
  trashArgv,
  typed,
} from "./paths";

const entry = (name: string, folder = false): Entry => ({ name, folder, size: undefined, modifiedMs: undefined });

describe("paths", () => {
  test("join, parent and name", () => {
    expect(joined("/home/a", "b")).toBe("/home/a/b");
    expect(joined("/", "b")).toBe("/b");
    expect(parentOf("/home/a/b/")).toBe("/home/a");
    expect(parentOf("/home")).toBe("/");
    expect(parentOf("/")).toBe("/");
    expect(nameOf("/home/a/b")).toBe("b");
    expect(nameOf("/")).toBe("/");
  });

  test("the home shows as ~, and a typed ~ or relative path resolves", () => {
    expect(shown("/home/a", "/home/a")).toBe("~");
    expect(shown("/home/a/x", "/home/a")).toBe("~/x");
    expect(shown("/home/ab", "/home/a")).toBe("/home/ab");
    expect(typed("~/x", "/home/a", "/tmp")).toBe("/home/a/x");
    expect(typed("y", "/home/a", "/tmp")).toBe("/tmp/y");
    expect(typed(" /etc ", "/home/a", "/tmp")).toBe("/etc");
  });
});

describe("listed", () => {
  const entries = [entry("b10"), entry("b2"), entry("Docs", true), entry(".hidden"), entry("a", true)];

  test("puts folders first, sorts numbers as numbers, and hides dot files", () => {
    expect(listed(entries, false).map(({ name }) => name)).toEqual(["a", "Docs", "b2", "b10"]);
    expect(listed(entries, true).map(({ name }) => name)).toContain(".hidden");
  });

  test("keeps what holds every word of the filter", () => {
    expect(listed(entries, false, "b 1").map(({ name }) => name)).toEqual(["b10"]);
  });
});

test("sizeText", () => {
  expect(sizeText(0)).toBe("0 B");
  expect(sizeText(1500)).toBe("1.5 KB");
  expect(sizeText(12_000_000)).toBe("12 MB");
});

test("freeName and isName", () => {
  expect(freeName("a.txt", new Set())).toBe("a.txt");
  expect(freeName("a.txt", new Set(["a.txt", "a 2.txt"]))).toBe("a 3.txt");
  expect(freeName("New folder", new Set(["New folder"]))).toBe("New folder 2");
  expect(isName("ok")).toBe(true);
  expect(isName("a/b")).toBe(false);
  expect(isName("..")).toBe(false);
});

test("the gio commands", () => {
  expect(trashArgv(["/a", "-b"])).toEqual(["gio", "trash", "--", "/a", "-b"]);
  expect(renameArgv("/x/a", "b")).toEqual(["gio", "rename", "--", "/x/a", "b"]);
  expect(pasteArgvs("copy", ["/x/a.txt", "/y/a.txt"], "/z", new Set(["a.txt"]))).toEqual([
    ["gio", "copy", "--", "/x/a.txt", "/z/a 2.txt"],
    ["gio", "copy", "--", "/y/a.txt", "/z/a 3.txt"],
  ]);
  expect(pasteArgvs("move", ["/z/a.txt"], "/z", new Set(["a.txt"]))).toEqual([]);
});

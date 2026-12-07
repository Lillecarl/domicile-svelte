import { describe, expect, test } from "bun:test";

import { fileRow, openCommand, typedPath } from "./files";

describe("fileRow", () => {
  test("splits a found file into its name and folder", () => {
    expect(fileRow("Notes/today.org")).toEqual({
      path: "Notes/today.org",
      name: "today.org",
      folder: "Notes",
      isFolder: false,
    });
  });

  test("reads a trailing slash as a folder, and the top of home as no folder", () => {
    expect(fileRow("Code/")).toEqual({ path: "Code", name: "Code", folder: undefined, isFolder: true });
  });

  test("keeps / as the folder of a top-level absolute path", () => {
    expect(fileRow("/etc")).toEqual({ path: "/etc", name: "etc", folder: "/", isFolder: false });
  });
});

describe("typedPath", () => {
  test("reads absolute paths and paths from home", () => {
    expect(typedPath(" /etc/hosts ")?.path).toBe("/etc/hosts");
    expect(typedPath("~/Notes/")).toEqual({ path: "Notes", name: "Notes", folder: undefined, isFolder: true });
    expect(typedPath("~")).toEqual({ path: "", name: "~", folder: undefined, isFolder: true });
    expect(typedPath("/")?.isFolder).toBe(true);
  });

  test("leaves words, addresses and a ~ in the middle alone", () => {
    expect(typedPath("firefox")).toBeUndefined();
    expect(typedPath("example.com/a")).toBeUndefined();
    expect(typedPath("a ~/b")).toBeUndefined();
    expect(typedPath("~user")).toBeUndefined();
  });
});

describe("openCommand", () => {
  test("passes the path as an argument, never inside the script", () => {
    const argv = openCommand("; rm -rf ~");
    expect(argv.at(-1)).toBe("; rm -rf ~");
    expect(argv[2]).not.toContain("rm");
  });
});

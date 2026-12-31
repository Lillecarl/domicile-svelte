import { expect, test } from "bun:test";

import { appAtOrigin, appsSource, joined, matching } from "./item";

const windows = [
  { title: "pymux ~", app: "kitty" },
  { title: "Vim (text editor) - Wikipedia", app: "browser" },
  { title: "kitty config", app: "editor" },
];
const texts = (window: (typeof windows)[number]) => [window.title, window.app];

test("a blank query keeps every item in order", () => {
  expect(matching(windows, "  ", texts)).toEqual(windows);
});

test("a page's app is the one at its origin, whole", () => {
  const origins = new Map([
    ["phone", "domicile://app-1"],
    ["nfc", "domicile://app-12"],
  ]);
  expect(appAtOrigin(origins, "domicile://app-12/#tag")).toBe("nfc");
  expect(appAtOrigin(origins, "domicile://app-1")).toBe("phone");
  expect(appAtOrigin(origins, "domicile://app-123/")).toBeUndefined();
});

test("every word must appear in some text, in any case", () => {
  expect(matching(windows, "WIKI vim", texts)).toEqual([windows[1]]);
  expect(matching(windows, "vim emacs", texts)).toEqual([]);
});

test("a first text that starts with the query ranks first", () => {
  expect(matching(windows, "kitty", texts)).toEqual([windows[2], windows[0]]);
});

test("an app is found by its keywords, and runs as a row", () => {
  const ran: string[] = [];
  const source = appsSource(() => [
    {
      key: "own:files",
      name: "Files",
      comment: "Browse your files",
      keywords: ["folder"],
      run: () => ran.push("files"),
    },
    { key: "own:patchbay", name: "Patchbay", run: () => ran.push("patchbay") },
  ]);
  const [row] = source.search("folder");
  expect(row).toMatchObject({ key: "own:files", label: "Files", detail: "Browse your files" });
  void row?.run();
  expect(ran).toEqual(["files"]);
  expect(source.search("").map(({ key }) => key)).toEqual(["own:files", "own:patchbay"]);
});

test("joined sources list every row in order, and each hears a cancel", () => {
  const canceled: string[] = [];
  const one = { search: () => [{ key: "a", label: "A", run: () => undefined }], cancel: () => canceled.push("one") };
  const two = { search: () => [{ key: "b", label: "B", run: () => undefined }] };
  const both = joined(one, two);
  expect(both.search("x").map(({ key }) => key)).toEqual(["a", "b"]);
  both.cancel?.();
  expect(canceled).toEqual(["one"]);
});

import { describe, expect, test } from "bun:test";

import { type Bookmark, isBookmarked, matching, merged, parsed, serialized, toggled } from "./bookmarks";

const mark = (url: string, added = 0, title = ""): Bookmark => ({ url, title, added });
const urls = (list: readonly Bookmark[]) => list.map(({ url }) => url);

describe("toggled", () => {
  test("adds a page, and removes it again by any spelling", () => {
    const one = toggled([], "https://a.org", "A", 5);
    expect(one).toEqual([mark("https://a.org", 5, "A")]);
    expect(isBookmarked(one, "https://a.org/")).toBe(true);
    expect(toggled(one, "https://a.org/", "", 6)).toEqual([]);
  });
});

describe("merged", () => {
  test("keeps the saved ones and adds the recent ones once", () => {
    expect(urls(merged([mark("https://a.org/"), mark("https://b.org/")], [mark("https://b.org/", 9)]))).toEqual([
      "https://a.org/",
      "https://b.org/",
    ]);
  });
});

describe("matching", () => {
  const list = [mark("https://a.org/docs", 1, "Alpha docs"), mark("https://b.org/", 2, "Beta docs")];

  test("matches every word in the address or title, newest first", () => {
    expect(urls(matching(list, "docs"))).toEqual(["https://b.org/", "https://a.org/docs"]);
    expect(urls(matching(list, "alpha a.org"))).toEqual(["https://a.org/docs"]);
    expect(matching(list, " ")).toEqual([]);
  });
});

describe("parsed", () => {
  test("reads what serialized saves, and drops what it cannot read", () => {
    const list = [mark("https://a.org/", 3, "A")];
    expect(parsed(serialized(list))).toEqual(list);
    expect(parsed('{"bookmarks":[{"url":"x"}]}')).toEqual([]);
    expect(parsed("{")).toEqual([]);
  });
});

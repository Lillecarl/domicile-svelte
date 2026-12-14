import { describe, expect, test } from "bun:test";

import {
  clearedSince,
  completed,
  newest,
  forgotten,
  merged,
  parsed,
  recordable,
  samePage,
  recorded,
  serialized,
  sightings,
  suggested,
  tabShowing,
  type OpenPage,
  type Visit,
  type Visits,
  worth,
} from "./visits";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1000 * DAY;
const visit = (url: string, count: number, daysAgo = 0, title = ""): Visit => ({
  url,
  title,
  count,
  last: NOW - daysAgo * DAY,
});
const urls = (visits: Visits) => visits.map(({ url }) => url);

describe("recordable", () => {
  test("takes web pages only", () => {
    expect(recordable("https://example.com/")).toBe(true);
    expect(recordable("http://example.com/")).toBe(true);
    expect(recordable("about:blank")).toBe(false);
    expect(recordable("chrome-extension://abc/popup.html")).toBe(false);
  });
});

describe("sightings", () => {
  const page = (id: string, url: string, title = "", isPrivate = false) => ({
    id,
    url,
    title,
    isPrivate,
    isApp: false,
  });
  test("a new address is a visit, a new title is not, and the first listing counts nothing", () => {
    const first = [page("1", "https://a.example/")];
    expect(sightings(undefined, first)).toEqual([{ url: "https://a.example/", title: "", counted: false }]);
    const titled = [page("1", "https://a.example/", "A")];
    expect(sightings(first, titled)).toEqual([{ url: "https://a.example/", title: "A", counted: false }]);
    expect(sightings(titled, titled)).toEqual([]);
    const moved = [
      page("1", "https://b.example/", "A"),
      page("2", "https://c.example/"),
      page("3", "https://p/", "", true),
    ];
    expect(sightings(titled, moved).map(({ url, counted }) => [url, counted])).toEqual([
      ["https://b.example/", true],
      ["https://c.example/", true],
    ]);
  });
});

describe("samePage", () => {
  test("reads two spellings of one address as one page", () => {
    expect(samePage("https://a.org", "https://a.org/")).toBe(true);
    expect(samePage("https://a.org/x", "https://a.org/y")).toBe(false);
  });
});

describe("tabShowing", () => {
  const page = (key: string, url: string, profile?: string, isPrivate = false): OpenPage => ({
    key,
    url,
    profile,
    isPrivate,
  });
  const from = page("a", "https://a.org/");

  test("finds another page showing the address, in the same profile", () => {
    expect(tabShowing([from, page("b", "https://b.org/")], "https://b.org", from)).toBe("b");
    expect(tabShowing([from], "https://a.org/", from)).toBeUndefined();
  });

  test("never crosses a profile, or between private and normal", () => {
    expect(tabShowing([page("b", "https://b.org/", "work")], "https://b.org/", from)).toBeUndefined();
    expect(tabShowing([page("b", "https://b.org/", undefined, true)], "https://b.org/", from)).toBeUndefined();
  });
});

describe("worth", () => {
  test("weighs a visit by how lately it was", () => {
    expect(worth(visit("a", 2), NOW)).toBe(200);
    expect(worth(visit("a", 2, 10), NOW)).toBe(140);
    expect(worth(visit("a", 2, 365), NOW)).toBe(20);
  });
});

describe("recorded", () => {
  test("adds a new address once, counted or not", () => {
    expect(recorded([], "https://a.org/", "A", NOW, false)).toEqual([visit("https://a.org/", 1, 0, "A")]);
  });

  test("counts a visit, and takes a later title without counting", () => {
    const once = [visit("https://a.org/", 1, 3)];
    expect(recorded(once, "https://a.org/", "", NOW, true)).toEqual([visit("https://a.org/", 2)]);
    expect(recorded(once, "https://a.org/", "A", NOW, false)).toEqual([visit("https://a.org/", 1, 3, "A")]);
  });

  test("changes nothing for nothing new", () => {
    const once = [visit("https://a.org/", 1, 3, "A")];
    expect(recorded(once, "https://a.org/", "", NOW, false)).toBe(once);
  });

  test("keeps the most worth, dropping the least", () => {
    const two = [visit("https://old.org/", 1, 365), visit("https://often.org/", 9)];
    expect(urls(recorded(two, "https://new.org/", "", NOW, true, 2))).toEqual([
      "https://often.org/",
      "https://new.org/",
    ]);
  });
});

describe("forgotten", () => {
  test("drops one address", () => {
    expect(urls(forgotten([visit("https://a.org/", 1), visit("https://b.org/", 1)], "https://a.org/"))).toEqual([
      "https://b.org/",
    ]);
  });
});

describe("clearedSince", () => {
  test("drops what was last visited since then", () => {
    const visits = [visit("https://old.org/", 1, 3), visit("https://new.org/", 1)];
    expect(urls(clearedSince(visits, NOW - DAY))).toEqual(["https://old.org/"]);
    expect(clearedSince(visits, 0)).toEqual([]);
  });
});

describe("newest", () => {
  const visits = [visit("https://a.org/", 9, 3, "Alpha"), visit("https://b.org/", 1, 1, "Beta")];

  test("lists the last visited first, all of them for a blank line", () => {
    expect(urls(newest(visits, ""))).toEqual(["https://b.org/", "https://a.org/"]);
    expect(urls(newest(visits, "alpha"))).toEqual(["https://a.org/"]);
  });
});

describe("suggested", () => {
  const history = [
    visit("https://www.github.com/", 3),
    visit("https://docs.example.com/git-tutorial", 9, 0, "Learn git"),
    visit("https://news.org/", 5, 0, "News"),
  ];

  test("puts a host that starts with the line first, then the worth most", () => {
    expect(urls(suggested(history, "git", NOW))).toEqual([
      "https://www.github.com/",
      "https://docs.example.com/git-tutorial",
    ]);
  });

  test("matches every word, in the address or the title", () => {
    expect(urls(suggested(history, "learn tutorial", NOW))).toEqual(["https://docs.example.com/git-tutorial"]);
    expect(urls(suggested(history, "learn news", NOW))).toEqual([]);
  });

  test("suggests nothing for a blank line, and at most `most`", () => {
    expect(suggested(history, "  ", NOW)).toEqual([]);
    expect(suggested(history, "o", NOW, 2)).toHaveLength(2);
  });
});

describe("completed", () => {
  const history = [
    visit("https://www.github.com/a", 2),
    visit("https://github.com/b", 2),
    visit("https://gitlab.com/", 1),
  ];

  test("completes to the host worth most, without www.", () => {
    expect(completed(history, "gi", NOW)).toBe("github.com");
    expect(completed(history, "gitl", NOW)).toBe("gitlab.com");
  });

  test("completes a typed www. to a host with it, and keeps the typed case", () => {
    expect(completed(history, "www.g", NOW)).toBe("www.github.com");
    expect(completed(history, "GI", NOW)).toBe("GIthub.com");
  });

  test("completes nothing for a space, a path, a whole host or no match", () => {
    expect(completed(history, "git hub", NOW)).toBeUndefined();
    expect(completed(history, "github.com/", NOW)).toBeUndefined();
    expect(completed(history, "github.com", NOW)).toBeUndefined();
    expect(completed(history, "zz", NOW)).toBeUndefined();
  });
});

describe("merged", () => {
  test("adds counts, keeps the later visit and the newer title", () => {
    const saved = [visit("https://a.org/", 3, 5, "Old"), visit("https://b.org/", 1, 2)];
    const recent = [visit("https://a.org/", 1, 0, "New"), visit("https://c.org/", 1)];
    expect(merged(saved, recent)).toEqual([
      visit("https://a.org/", 4, 0, "New"),
      visit("https://b.org/", 1, 2),
      visit("https://c.org/", 1),
    ]);
  });
});

describe("parsed", () => {
  test("reads what serialized saves, and drops what it cannot read", () => {
    const history = [visit("https://a.org/", 2, 1, "A")];
    expect(parsed(serialized(history))).toEqual(history);
    expect(parsed('{"visits":[{"url":"x"},{"url":"y","title":"","count":1,"last":0}]}')).toEqual([
      { url: "y", title: "", count: 1, last: 0 },
    ]);
    expect(parsed("not json")).toEqual([]);
  });
});

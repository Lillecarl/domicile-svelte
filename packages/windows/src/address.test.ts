import { expect, test } from "bun:test";

import { addressOf, DEFAULT_SEARCH, searchUrl } from "./address";

test("a URL with a scheme loads as typed", () => {
  expect(addressOf(" about:blank ", DEFAULT_SEARCH)).toEqual({ kind: "url", url: "about:blank" });
  expect(addressOf("http://localhost:8080", DEFAULT_SEARCH)).toEqual({ kind: "url", url: "http://localhost:8080" });
});

test("a dotted word loads over https", () => {
  expect(addressOf("en.wikipedia.org/wiki/Vim", DEFAULT_SEARCH)).toEqual({
    kind: "url",
    url: "https://en.wikipedia.org/wiki/Vim",
  });
});

test("anything else searches", () => {
  expect(addressOf("vim modes", DEFAULT_SEARCH)).toEqual({
    kind: "search",
    url: "https://kagi.com/search?q=vim%20modes",
    words: "vim modes",
  });
});

test("a search engine's address takes the words where %s is", () => {
  expect(searchUrl("a&b", "https://duckduckgo.com/?q=%s&ia=web")).toBe("https://duckduckgo.com/?q=a%26b&ia=web");
});

test("a search engine's address with no %s takes the words at its end", () => {
  expect(searchUrl("vim", "https://www.google.com/search?q=")).toBe("https://www.google.com/search?q=vim");
});

test("!p anywhere opens the rest in a private window", () => {
  expect(addressOf("!p vim modes", DEFAULT_SEARCH)).toEqual({
    kind: "search",
    url: "https://kagi.com/search?q=vim%20modes",
    words: "vim modes",
    private: true,
  });
  expect(addressOf("example.com !p", DEFAULT_SEARCH)).toEqual({
    kind: "url",
    url: "https://example.com",
    private: true,
  });
  expect(addressOf("!p", DEFAULT_SEARCH)).toBeUndefined();
});

test("!gh with one name opens it on GitHub; other tags go to the engine", () => {
  expect(addressOf("!gh cprussin/domicile", DEFAULT_SEARCH)).toEqual({
    kind: "url",
    url: "https://github.com/cprussin/domicile",
  });
  expect(addressOf("nixidae !gh", DEFAULT_SEARCH)?.url).toBe("https://github.com/nixidae");
  expect(addressOf("!gh two words", DEFAULT_SEARCH)?.kind).toBe("search");
  expect(addressOf("!yt cats", DEFAULT_SEARCH)?.url).toBe("https://kagi.com/search?q=!yt%20cats");
});

test("blank text names nothing", () => {
  expect(addressOf("   ", DEFAULT_SEARCH)).toBeUndefined();
});

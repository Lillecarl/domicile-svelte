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

test("blank text names nothing", () => {
  expect(addressOf("   ", DEFAULT_SEARCH)).toBeUndefined();
});

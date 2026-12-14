import { expect, test } from "bun:test";

import { suggestionsOf, suggestionsUrl } from "./suggestions";

test("suggestionsUrl puts the words in, encoded", () => {
  expect(suggestionsUrl("https://kagi.com/api/autosuggest?q=%s", " a&b ")).toBe(
    "https://kagi.com/api/autosuggest?q=a%26b",
  );
});

test("suggestionsOf reads an OpenSearch answer, without the typed words", () => {
  const body = '["nixos",["nixos","nixos iso","nixos wiki",3]]';
  expect(suggestionsOf(body, "NixOS ")).toEqual(["nixos iso", "nixos wiki"]);
  expect(suggestionsOf(body, "nixos", 1)).toEqual(["nixos iso"]);
  expect(suggestionsOf("{}", "x")).toEqual([]);
  expect(suggestionsOf("<html>", "x")).toEqual([]);
});

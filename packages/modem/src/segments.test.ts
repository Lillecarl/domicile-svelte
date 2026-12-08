import { expect, test } from "bun:test";

import { segments } from "./segments";

test("GSM text fits 160 in one SMS and 153 a part after", () => {
  expect(segments("")).toEqual({ parts: 0, left: 160, gsm: true });
  expect(segments("a".repeat(160))).toEqual({ parts: 1, left: 0, gsm: true });
  expect(segments("a".repeat(161))).toEqual({ parts: 2, left: 145, gsm: true });
  expect(segments("Hej på dig, Åsa!")).toMatchObject({ parts: 1, gsm: true });
});

test("an extension character such as € takes two", () => {
  expect(segments("€".repeat(80))).toEqual({ parts: 1, left: 0, gsm: true });
  expect(segments("€".repeat(81))).toMatchObject({ parts: 2 });
});

test("one character outside GSM makes the text UCS-2, 70 and 67", () => {
  expect(segments("ok 👍")).toEqual({ parts: 1, left: 65, gsm: false });
  expect(segments("ś".repeat(71))).toEqual({ parts: 2, left: 63, gsm: false });
});

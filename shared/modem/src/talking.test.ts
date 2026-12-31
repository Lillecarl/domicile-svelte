import { expect, test } from "bun:test";

import { talkingQuery, talkingTo } from "./talking";

const PAGE = "domicile://app-1/";

test("a number, or a sender's name, comes back as it went in", () => {
  for (const who of ["+46701234567", "070-123 45 67", "Bank & Co", "*100#"]) {
    expect(talkingTo(`${PAGE}${talkingQuery(who)}`)).toBe(who);
  }
});

test("a request after it changes nothing", () => {
  expect(talkingTo(`${PAGE}${talkingQuery("+46701")}#sms:+46702`)).toBe("+46701");
});

test("no conversation, or no address, is nobody", () => {
  expect(talkingTo(PAGE)).toBeUndefined();
  expect(talkingTo(`${PAGE}#sms:+46702`)).toBeUndefined();
  expect(talkingTo("")).toBeUndefined();
});

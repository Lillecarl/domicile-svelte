import { describe, expect, test } from "bun:test";

import { WIRE_HOLDER } from "./fake";
import { ageOf, expired, holderOf, jpegUrl, nameCase, Sex } from "./holder";

describe("the holder", () => {
  test("parses every field the plugin sent", () => {
    expect(holderOf(WIRE_HOLDER)).toEqual({
      documentType: "I",
      issuer: "UTO",
      documentNumber: "D23145890",
      surname: "ERIKSSON",
      givenNames: "ANNA MARIA",
      nationality: "UTO",
      birth: "1974-08-12",
      sex: Sex.Female,
      expiry: "2012-04-15",
      face: Uint8Array.of(0xff, 0xd8, 0xff, 0xe0),
    });
  });

  test("an entry of another type, or no holder at all, is left out", () => {
    expect(
      holderOf({ ...WIRE_HOLDER, surname: { signature: "i", value: 1 }, sex: { signature: "s", value: "Q" } }),
    ).not.toHaveProperty("surname");
    expect(holderOf({ sex: { signature: "s", value: "Q" } })).toEqual({});
    expect(holderOf(undefined)).toEqual({});
  });

  test("age counts whole years", () => {
    expect(ageOf("1974-08-12", new Date(2026, 7, 11))).toBe(51);
    expect(ageOf("1974-08-12", new Date(2026, 7, 12))).toBe(52);
    expect(ageOf("74<<<<", new Date(2026, 7, 12))).toBeUndefined();
  });

  test("a document expires after its last day", () => {
    expect(expired("2026-12-27", new Date(2026, 11, 27, 23))).toBe(false);
    expect(expired("2026-12-26", new Date(2026, 11, 27))).toBe(true);
    expect(expired("26<<<<", new Date(2026, 11, 27))).toBe(false);
  });

  test("names read as people write them", () => {
    expect(nameCase("ANNA MARIA")).toBe("Anna Maria");
    expect(nameCase("SMITH-JONES")).toBe("Smith-Jones");
  });

  test("a JPEG becomes a data URL", () => {
    expect(jpegUrl(Uint8Array.of(0xff, 0xd8, 0xff))).toBe("data:image/jpeg;base64,/9j/");
  });
});

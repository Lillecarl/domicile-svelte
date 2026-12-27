import { describe, expect, test } from "bun:test";

import { Refusal } from "./emrtd";
import { fakeEmrtd } from "./fake";
import { canOf, documentNumberOf, identify, mrzDateOf, mrzOf, readWith } from "./identify";

const PHOTO = Uint8Array.of(0xff, 0xd8, 0xff, 0xd9);
const running = { stopped: () => false, found: () => undefined };

describe("an ID document read", () => {
  test("opens the chip with the candidates the photo gave", async () => {
    const emrtd = fakeEmrtd("123456", ["123456", "128456"]);
    const found: (readonly string[])[] = [];
    const outcome = await identify(emrtd, PHOTO, { ...running, found: (cans) => found.push(cans) });
    expect(outcome.kind === "read" && outcome.document.opened).toEqual({ kind: "can", can: "123456" });
    expect(emrtd.photos).toEqual([PHOTO]);
    expect(found).toEqual([["123456", "128456"]]);
    expect(emrtd.tried).toEqual([["123456", "128456"]]);
  });

  test("a photo with no CAN asks for another and leaves the reader alone", async () => {
    const emrtd = fakeEmrtd("123456", []);
    expect(await identify(emrtd, PHOTO, running)).toEqual({ kind: "no-can" });
    expect(emrtd.tried).toEqual([]);
  });

  test("a CAN the chip refuses names the candidates", async () => {
    const outcome = await identify(fakeEmrtd("123456", ["128456"]), PHOTO, running);
    expect(outcome.kind === "failed" && outcome.problem).toContain("refused 128456");
  });

  test("no card on the reader says so", async () => {
    const emrtd = fakeEmrtd("123456", ["123456"], { refusal: Refusal.NoCard, message: "NoTag" });
    const outcome = await identify(emrtd, PHOTO, running);
    expect(outcome.kind === "failed" && outcome.problem).toContain("No card came to the reader");
  });

  test("stopped while finding ends before the reader is taken", async () => {
    const emrtd = fakeEmrtd("123456");
    expect(await identify(emrtd, PHOTO, { ...running, stopped: () => true })).toEqual({ kind: "stopped" });
    expect(emrtd.tried).toEqual([]);
  });
});

describe("a typed CAN", () => {
  test("is six digits, spaces ignored", () => {
    expect(canOf(" 123 456 ")).toBe("123456");
    expect(canOf("12345")).toBeUndefined();
    expect(canOf("1234567")).toBeUndefined();
    expect(canOf("12345a")).toBeUndefined();
  });

  test("opens the chip with no photo", async () => {
    const emrtd = fakeEmrtd("123456");
    const outcome = await readWith(emrtd, { kind: "can", cans: ["123456"] }, running);
    expect(outcome.kind === "read" && outcome.document.opened).toEqual({ kind: "can", can: "123456" });
    expect(emrtd.photos).toEqual([]);
    expect(emrtd.tried).toEqual([["123456"]]);
  });
});

const MRZ = { document: "L898902C", birth: "690806", expiry: "940623" };

describe("an MRZ read", () => {
  test("typed fields become the MRZ's", () => {
    expect(mrzOf(" l898 902c< ", "1969-08-06", "94.06.23")).toEqual(MRZ);
    expect(mrzOf("L898902C", "690806", "19940623")).toEqual(MRZ);
  });

  test("a field that does not read is no MRZ", () => {
    expect(documentNumberOf("L898-902C")).toBeUndefined();
    expect(documentNumberOf("1234567890")).toBeUndefined();
    expect(mrzDateOf("1969-13-06")).toBeUndefined();
    expect(mrzDateOf("1969-08-00")).toBeUndefined();
    expect(mrzDateOf("69086")).toBeUndefined();
    expect(mrzOf("L898902C", "690806", "")).toBeUndefined();
  });

  test("opens the chip with the typed MRZ", async () => {
    const emrtd = fakeEmrtd("123456", undefined, undefined, MRZ);
    const outcome = await readWith(emrtd, { kind: "mrz", mrz: MRZ }, running);
    expect(outcome.kind === "read" && outcome.document.opened).toEqual({ kind: "mrz", mrz: MRZ });
    expect(emrtd.triedMrz).toEqual([[MRZ]]);
    expect(emrtd.tried).toEqual([]);
  });

  test("a refused MRZ says which fields to check", async () => {
    const emrtd = fakeEmrtd("123456", undefined, undefined, MRZ);
    const outcome = await readWith(emrtd, { kind: "mrz", mrz: { ...MRZ, expiry: "950623" } }, running);
    expect(outcome.kind === "failed" && outcome.problem).toContain("document number and both dates");
  });
});

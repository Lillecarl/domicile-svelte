import { describe, expect, test } from "bun:test";

import { Refusal } from "./emrtd";
import { fakeEmrtd } from "./fake";
import { canOf, identify, readWith } from "./identify";

const PHOTO = Uint8Array.of(0xff, 0xd8, 0xff, 0xd9);
const running = { stopped: () => false, found: () => undefined };

describe("an ID document read", () => {
  test("opens the chip with the candidates the photo gave", async () => {
    const emrtd = fakeEmrtd("123456", ["123456", "128456"]);
    const found: (readonly string[])[] = [];
    const outcome = await identify(emrtd, PHOTO, { ...running, found: (cans) => found.push(cans) });
    expect(outcome.kind === "read" && outcome.document.can).toBe("123456");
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
    const outcome = await readWith(emrtd, ["123456"], running);
    expect(outcome.kind === "read" && outcome.document.can).toBe("123456");
    expect(emrtd.photos).toEqual([]);
    expect(emrtd.tried).toEqual([["123456"]]);
  });
});

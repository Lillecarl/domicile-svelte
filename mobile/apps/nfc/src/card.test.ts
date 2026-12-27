import type { Result } from "@cprussin/option-result";
import { describe, expect, test } from "bun:test";

import { hex } from "./apdu";
import { readCard } from "./card";
import { fakeReader, SAMPLE_NDEF } from "./fake";
import { parseNdef, Tnf } from "./ndef";
import { tagOf } from "./reader";

const UID = Uint8Array.of(0x08, 0x92, 0xb2, 0x0e);

const ok = <T extends NonNullable<unknown>>(result: Result<T, string>): T =>
  result.match({
    Ok: (value) => value,
    Err: (error) => {
      throw new Error(error);
    },
  });

describe("NDEF", () => {
  test("a URI and a text record", () => {
    expect(parseNdef(SAMPLE_NDEF)?.map((record) => record.content)).toEqual([
      { kind: "uri", uri: "https://www.example.org" },
      { kind: "text", text: "Hello", language: "en" },
    ]);
  });

  test("a record that runs past the end is no message", () => {
    expect(parseNdef(SAMPLE_NDEF.subarray(0, 10))).toBeUndefined();
  });

  test("a media record keeps its type", () => {
    const vcard = Uint8Array.of(0xd2, 0x0a, 0x03, ...new TextEncoder().encode("text/vcard"), 0x41, 0x42, 0x43);
    const [record] = parseNdef(vcard) ?? [];
    expect(record?.tnf).toBe(Tnf.Media);
    expect(record?.content).toEqual({ kind: "media", type: "text/vcard", size: 3 });
  });
});

describe("a card", () => {
  test("a Type 4 tag's message, read in MLe steps", async () => {
    const reader = fakeReader({ uid: UID, ndef: SAMPLE_NDEF, mle: 8 });
    await reader.acquire();
    const card = ok(await readCard(reader.transceive));
    expect(card.emrtd).toBe(false);
    expect(card.ndef?.map((record) => record.type)).toEqual(["U", "T"]);
    // The message is 28 bytes: more than one READ BINARY of 6 (MLe 8 less the status word).
    expect(reader.sent.filter((apdu) => apdu[1] === 0xb0).length).toBeGreaterThan(3);
  });

  test("an ID card has an eMRTD and no NDEF application", async () => {
    const reader = fakeReader({ uid: UID, emrtd: true });
    await reader.acquire();
    const card = ok(await readCard(reader.transceive));
    expect(card).toEqual({ ndef: undefined, emrtd: true });
    expect(hex(reader.sent.at(-1)!)).toBe("00a4040c07a0000002471001");
  });

  test("a lost card is an error, not an empty card", async () => {
    const reader = fakeReader(undefined);
    await reader.acquire();
    expect((await readCard(reader.transceive)).isErr()).toBe(true);
  });
});

describe("plugd's Poll answer", () => {
  test("reads the a{sv} the desktop writes", () => {
    const body = [
      {
        uid: { signature: "ay", value: [8, 146, 178, 14] },
        protocol: { signature: "y", value: 4 },
        technology: { signature: "y", value: 0 },
      },
    ];
    expect(tagOf(body)).toEqual({ uid: UID, protocol: 4, technology: 0 });
    expect(tagOf([{}])).toBeUndefined();
  });
});

/** A reader with a card on it, for the tests and the demo build: a Type 4 tag's files answered by APDU. */
import { Err, None, Ok, type Result, Some } from "@cprussin/option-result";

import { AID_EMRTD, AID_NDEF, FILE_CC, SW_OK } from "./apdu";
import { type Document, type Emrtd, type Mrz, type Problem, Refusal } from "./emrtd";
import { Protocol, type Reader, type Tag, Technology } from "./reader";
import { Sex } from "./holder";
import { Authenticity, CheckState } from "./verdict";

const NDEF_FILE = 0xe104;
const SW_NOT_FOUND = 0x6a82;
const SW_UNSUPPORTED = 0x6d00;

export type FakeCard = {
  uid: Uint8Array;
  /** The NDEF message; undefined for a card without the NDEF application. */
  ndef?: Uint8Array;
  emrtd?: boolean;
  /** The capability container's MLe: how much one READ BINARY returns. */
  mle?: number;
};

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

/** The Type 4 files of `card`: the capability container and the NDEF file. */
const filesOf = (card: FakeCard, ndef: Uint8Array): Map<number, Uint8Array> => {
  const mle = card.mle ?? 0x3b;
  const cc = Uint8Array.of(
    0x00,
    0x0f,
    0x20,
    mle >> 8,
    mle & 0xff,
    0x00,
    0x34,
    0x04,
    0x06,
    0xe1,
    0x04,
    0x0f,
    0xff,
    0x00,
    0xff,
  );
  const file = new Uint8Array(2 + ndef.length);
  file.set([ndef.length >> 8, ndef.length & 0xff]);
  file.set(ndef, 2);
  return new Map([
    [FILE_CC, cc],
    [NDEF_FILE, file],
  ]);
};

/** Answer one APDU as `card` would; `selected` carries the selection between calls. */
export const answer = (card: FakeCard, selected: { app?: string; file?: number }, apdu: Uint8Array): Uint8Array => {
  const status = (sw: number, data: Uint8Array = new Uint8Array()) => Uint8Array.of(...data, sw >> 8, sw & 0xff);
  const [cla, ins, p1, p2, lc] = apdu;
  if (cla !== 0x00) return status(SW_UNSUPPORTED);
  if (ins === 0xa4 && p1 === 0x04) {
    const aid = apdu.subarray(5, 5 + (lc ?? 0));
    if (card.ndef !== undefined && sameBytes(aid, AID_NDEF)) selected.app = "ndef";
    else if (card.emrtd && sameBytes(aid, AID_EMRTD)) selected.app = "emrtd";
    else return status(SW_NOT_FOUND);
    selected.file = undefined;
    return status(SW_OK);
  }
  if (ins === 0xa4 && p1 === 0x00 && p2 === 0x0c && selected.app === "ndef" && card.ndef !== undefined) {
    const fid = (apdu[5]! << 8) | apdu[6]!;
    if (!filesOf(card, card.ndef).has(fid)) return status(SW_NOT_FOUND);
    selected.file = fid;
    return status(SW_OK);
  }
  if (ins === 0xb0 && selected.file !== undefined && card.ndef !== undefined) {
    const data = filesOf(card, card.ndef).get(selected.file)!;
    const offset = (p1! << 8) | p2!;
    const want = apdu[4] || 256;
    return status(SW_OK, data.subarray(offset, offset + Math.min(want, card.mle ?? 0x3b)));
  }
  return status(SW_UNSUPPORTED);
};

/** A reader holding `card`, or no card; records the APDUs it was sent. */
export const fakeReader = (card: FakeCard | undefined): Reader & { sent: Uint8Array[]; held: boolean } => {
  const selected: { app?: string; file?: number } = {};
  const reader: Reader & { sent: Uint8Array[]; held: boolean } = {
    sent: [],
    held: false,
    acquire: async () => {
      reader.held = true;
      return Ok(true);
    },
    release: async () => {
      reader.held = false;
      return Ok(true);
    },
    poll: async () => {
      if (!reader.held) return Err("not the holder");
      if (card === undefined) return Ok(None<Tag>());
      return Ok(Some<Tag>({ uid: card.uid, protocol: Protocol.IsoDep, technology: Technology.A }));
    },
    transceive: async (apdu: Uint8Array) => {
      if (!reader.held || card === undefined) return Err("no card");
      reader.sent.push(apdu);
      return Ok(answer(card, selected, apdu));
    },
  };
  return reader;
};

/**
 * An eMRTD plugin whose photos all show `cans`, and whose chip opens with
 * `can`, or with `mrz`: a document of two made-up files. Records the calls
 * it was sent.
 */
export const fakeEmrtd = (
  can: string,
  cans: readonly string[] = [can],
  read?: Problem,
  mrz?: Mrz,
): Emrtd & { photos: Uint8Array[]; tried: (readonly string[])[]; triedMrz: (readonly Mrz[])[] } => {
  const document: Document = {
    opened: { kind: "can", can },
    files: new Map([
      ["EF.COM", Uint8Array.of(0x60, 0x00)],
      ["EF.SOD", Uint8Array.of(0x77, 0x00)],
    ]),
    verdict: {
      authenticity: Authenticity.Valid,
      checks: [
        { step: "signature", state: CheckState.Pass, detail: "ecdsa" },
        { step: "revocation", state: CheckState.Pass, detail: "list of 2026-12-01" },
      ],
      signer: "CN=Demo Document Signer,C=UT",
      issuer: "CN=Demo Country Signing CA,C=UT",
    },
    // ICAO 9303-5's made-up TD1 card.
    holder: {
      documentType: "I",
      issuer: "UTO",
      documentNumber: "D23145890",
      surname: "ERIKSSON",
      givenNames: "ANNA MARIA",
      nationality: "UTO",
      birth: "1974-08-12",
      sex: Sex.Female,
      expiry: "2012-04-15",
    },
  };
  const emrtd = {
    photos: [] as Uint8Array[],
    tried: [] as (readonly string[])[],
    triedMrz: [] as (readonly Mrz[])[],
    findCan: async (image: Uint8Array) => {
      emrtd.photos.push(image);
      return Ok<string[], string>([...cans]);
    },
    readDocument: async (tried: readonly string[]): Promise<Result<Document, Problem>> => {
      emrtd.tried.push(tried);
      if (read !== undefined) return Err(read);
      return tried.includes(can)
        ? Ok(document)
        : Err({ refusal: Refusal.WrongCan, message: "no candidate opened the chip" });
    },
    readDocumentMrz: async (candidates: readonly Mrz[]): Promise<Result<Document, Problem>> => {
      emrtd.triedMrz.push(candidates);
      if (read !== undefined) return Err(read);
      const opener = candidates.find(
        (each) => each.document === mrz?.document && each.birth === mrz.birth && each.expiry === mrz.expiry,
      );
      return opener === undefined
        ? Err({ refusal: Refusal.WrongMrz, message: "no candidate opened the chip" })
        : Ok({ ...document, opened: { kind: "mrz", mrz: opener } });
    },
  };
  return emrtd;
};

/** An NDEF message of a URI record and an English text record. */
export const SAMPLE_NDEF = Uint8Array.of(
  // MB, SR, well-known "U": https://www. + "example.org"
  0x91,
  0x01,
  0x0c,
  0x55,
  0x02,
  ...new TextEncoder().encode("example.org"),
  // ME, SR, well-known "T": UTF-8, "en", "Hello"
  0x51,
  0x01,
  0x08,
  0x54,
  0x02,
  0x65,
  0x6e,
  ...new TextEncoder().encode("Hello"),
);

// The verdict as the desktop's bridge writes it: each variant `{ signature, value }`, a struct an array.
export const WIRE_VERDICT = {
  result: { signature: "s", value: "incomplete" },
  checks: {
    signature: "a(sss)",
    value: [
      ["security-object", "pass", "sha512"],
      ["revocation", "skipped", "no revocation list"],
    ],
  },
  signer: { signature: "s", value: "CN=Swedish National ID Card Document Signer,O=Polismyndigheten,C=SE" },
  issuer: { signature: "s", value: "CN=Swedish Country Signing CA,O=Polismyndigheten,C=SE" },
};

// ICAO 9303-5's made-up TD1 card as the plugin sends it, with the first bytes of a JPEG for a face.
export const WIRE_HOLDER = {
  document_type: { signature: "s", value: "I" },
  issuer: { signature: "s", value: "UTO" },
  document_number: { signature: "s", value: "D23145890" },
  surname: { signature: "s", value: "ERIKSSON" },
  given_names: { signature: "s", value: "ANNA MARIA" },
  nationality: { signature: "s", value: "UTO" },
  birth: { signature: "s", value: "1974-08-12" },
  sex: { signature: "s", value: "F" },
  expiry: { signature: "s", value: "2012-04-15" },
  face: { signature: "ay", value: [0xff, 0xd8, 0xff, 0xe0] },
};

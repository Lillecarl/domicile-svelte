/** NDEF messages (NFC Forum NDEF 1.0), and the record types worth showing. */

export enum Tnf {
  Empty = 0,
  WellKnown = 1,
  Media = 2,
  AbsoluteUri = 3,
  External = 4,
  Unknown = 5,
  Unchanged = 6,
}

export type Content =
  | { kind: "text"; text: string; language: string }
  | { kind: "uri"; uri: string }
  | { kind: "media"; type: string; size: number }
  | { kind: "other"; type: string; size: number };

export type NdefRecord = { tnf: Tnf; type: string; id: string; payload: Uint8Array; content: Content };

// URI Record Type Definition, table 3: the abbreviation byte's prefixes.
const URI_PREFIXES = [
  "",
  "http://www.",
  "https://www.",
  "http://",
  "https://",
  "tel:",
  "mailto:",
  "ftp://anonymous:anonymous@",
  "ftp://ftp.",
  "ftps://",
  "sftp://",
  "smb://",
  "nfs://",
  "ftp://",
  "dav://",
  "news:",
  "telnet://",
  "imap:",
  "rtsp://",
  "urn:",
  "pop:",
  "sip:",
  "sips:",
  "tftp:",
  "btspp://",
  "btl2cap://",
  "btgoep://",
  "tcpobex://",
  "irdaobex://",
  "file://",
  "urn:epc:id:",
  "urn:epc:tag:",
  "urn:epc:pat:",
  "urn:epc:raw:",
  "urn:epc:",
  "urn:nfc:",
];

const ascii = new TextDecoder("ascii");
const utf8 = new TextDecoder("utf-8");
const utf16 = new TextDecoder("utf-16be");

const contentOf = (tnf: Tnf, type: string, payload: Uint8Array): Content => {
  if (tnf === Tnf.WellKnown && type === "T" && payload.length > 0) {
    const status = payload[0]!;
    const languageLength = status & 0x3f;
    const decoder = status & 0x80 ? utf16 : utf8;
    return {
      kind: "text",
      language: ascii.decode(payload.subarray(1, 1 + languageLength)),
      text: decoder.decode(payload.subarray(1 + languageLength)),
    };
  }
  if (tnf === Tnf.WellKnown && type === "U" && payload.length > 0) {
    return { kind: "uri", uri: (URI_PREFIXES[payload[0]!] ?? "") + utf8.decode(payload.subarray(1)) };
  }
  if (tnf === Tnf.AbsoluteUri) return { kind: "uri", uri: type };
  if (tnf === Tnf.Media) return { kind: "media", type, size: payload.length };
  return { kind: "other", type, size: payload.length };
};

/** The records of an NDEF message; undefined when the bytes are not one. Chunked records are not joined. */
export const parseNdef = (message: Uint8Array): NdefRecord[] | undefined => {
  const records: NdefRecord[] = [];
  let at = 0;
  while (at < message.length) {
    const header = message[at]!;
    const short = (header & 0x10) !== 0;
    const hasId = (header & 0x08) !== 0;
    const tnf = (header & 0x07) as Tnf;
    let next = at + 1;
    const typeLength = message[next++];
    if (typeLength === undefined) return undefined;
    let payloadLength: number;
    if (short) {
      const length = message[next++];
      if (length === undefined) return undefined;
      payloadLength = length;
    } else {
      if (next + 4 > message.length) return undefined;
      payloadLength = new DataView(message.buffer, message.byteOffset + next, 4).getUint32(0);
      next += 4;
    }
    const idLength = hasId ? message[next++] : 0;
    if (idLength === undefined) return undefined;
    const end = next + typeLength + idLength + payloadLength;
    if (end > message.length) return undefined;
    const type = ascii.decode(message.subarray(next, next + typeLength));
    const id = ascii.decode(message.subarray(next + typeLength, next + typeLength + idLength));
    const payload = message.subarray(next + typeLength + idLength, end);
    records.push({ tnf, type, id, payload, content: contentOf(tnf, type, payload) });
    at = end;
    if (header & 0x40) break;
  }
  return records;
};

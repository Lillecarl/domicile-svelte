/** ISO 7816-4 command APDUs the app sends, and the answers it reads. */

export const SW_OK = 0x9000;

/** The eMRTD application: ICAO Doc 9303's LDS1 AID, in passports and ID cards. */
export const AID_EMRTD = Uint8Array.of(0xa0, 0x00, 0x00, 0x02, 0x47, 0x10, 0x01);
/** The NDEF Tag Application of NFC Forum Type 4 tags, version 2. */
export const AID_NDEF = Uint8Array.of(0xd2, 0x76, 0x00, 0x00, 0x85, 0x01, 0x01);
export const FILE_CC = 0xe103;

export type Answer = { data: Uint8Array; sw: number };

/** SELECT by application name, first or only occurrence, no answer data. */
export const selectApp = (aid: Uint8Array): Uint8Array => Uint8Array.of(0x00, 0xa4, 0x04, 0x0c, aid.length, ...aid);

/** SELECT an elementary file by its identifier, no answer data. */
export const selectFile = (fid: number): Uint8Array =>
  Uint8Array.of(0x00, 0xa4, 0x00, 0x0c, 0x02, fid >> 8, fid & 0xff);

/** READ BINARY of `length` bytes at `offset`. */
export const readBinary = (offset: number, length: number): Uint8Array =>
  Uint8Array.of(0x00, 0xb0, offset >> 8, offset & 0xff, length & 0xff);

/** Split an answer into its data and status word; undefined when it is shorter than a status word. */
export const answerOf = (bytes: Uint8Array): Answer | undefined =>
  bytes.length < 2
    ? undefined
    : { data: bytes.subarray(0, -2), sw: (bytes[bytes.length - 2]! << 8) | bytes[bytes.length - 1]! };

export const hex = (bytes: Uint8Array, separator = ""): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(separator);

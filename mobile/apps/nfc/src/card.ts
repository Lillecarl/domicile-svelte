/**
 * What a card in the field is: its NDEF message (NFC Forum Type 4) and
 * whether it carries an eMRTD, read through APDUs over ISO-DEP.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";

import { AID_EMRTD, AID_NDEF, answerOf, FILE_CC, readBinary, selectApp, selectFile, SW_OK } from "./apdu";
import { type NdefRecord, parseNdef } from "./ndef";

export type Transceive = (apdu: Uint8Array) => Promise<Result<Uint8Array, string>>;

export type Card = {
  /** Undefined when the card has no NDEF application; empty when its message is empty. */
  ndef: NdefRecord[] | undefined;
  emrtd: boolean;
};

/** A transceive that failed: the reader or the link, not the card's answer. */
class Failed extends Error {}

/** Send `apdu`: the answer's data on 9000, undefined on any other status word. */
const command = async (transceive: Transceive, apdu: Uint8Array): Promise<Uint8Array | undefined> => {
  const bytes = (await transceive(apdu)).match({
    Ok: (answer) => answer,
    Err: (error) => {
      throw new Failed(error);
    },
  });
  const answer = answerOf(bytes);
  if (answer === undefined) throw new Failed(`a ${bytes.length}-byte answer has no status word`);
  return answer.sw === SW_OK ? answer.data : undefined;
};

const caught = async <T extends NonNullable<unknown>>(work: () => Promise<T>): Promise<Result<T, string>> => {
  try {
    return Ok(await work());
  } catch (error) {
    if (error instanceof Failed) return Err(error.message);
    throw error;
  }
};

/** `length` bytes of the selected file from `offset`, in READ BINARY steps of `chunk`. */
const readFile = async (
  transceive: Transceive,
  offset: number,
  length: number,
  chunk: number,
): Promise<Uint8Array | undefined> => {
  const out = new Uint8Array(length);
  for (let done = 0; done < length;) {
    const size = Math.min(chunk, length - done);
    const data = await command(transceive, readBinary(offset + done, size));
    if (data === undefined || data.length === 0) return undefined;
    out.set(data.subarray(0, size), done);
    done += Math.min(data.length, size);
  }
  return out;
};

// NFC Forum Type 4 Tag 2.0: the capability container names the NDEF file
// (TLV 04 at byte 7) and the largest READ BINARY answer (MLe, bytes 3-4).
const CC_LENGTH = 15;
const NDEF_FILE_TLV = 0x04;
const MAX_SHORT_READ = 0xfd;

const ndefOf = async (transceive: Transceive): Promise<NdefRecord[] | undefined> => {
  if ((await command(transceive, selectApp(AID_NDEF))) === undefined) return undefined;
  if ((await command(transceive, selectFile(FILE_CC))) === undefined) return undefined;
  const cc = await readFile(transceive, 0, CC_LENGTH, CC_LENGTH);
  if (cc === undefined || cc[7] !== NDEF_FILE_TLV) return undefined;
  const mle = Math.max(1, Math.min(((cc[3]! << 8) | cc[4]!) - 2, MAX_SHORT_READ));
  if ((await command(transceive, selectFile((cc[9]! << 8) | cc[10]!))) === undefined) return undefined;
  const nlen = await readFile(transceive, 0, 2, 2);
  if (nlen === undefined) return undefined;
  const size = (nlen[0]! << 8) | nlen[1]!;
  if (size === 0) return [];
  const message = await readFile(transceive, 2, size, mle);
  return message === undefined ? undefined : parseNdef(message);
};

export const readCard = (transceive: Transceive): Promise<Result<Card, string>> =>
  caught(async () => ({
    ndef: await ndefOf(transceive),
    emrtd: (await command(transceive, selectApp(AID_EMRTD))) !== undefined,
  }));

/**
 * One ID document read: find the CAN on a photo of the card's front, or
 * take a typed CAN or MRZ, then open the chip with it while the card lies
 * on the reader.
 */
import { type Document, type Emrtd, type Mrz, Refusal } from "./emrtd";

/** What a read opens the chip with: CANs, from a photo or typed, or one typed MRZ. */
export type Key = { kind: "can"; cans: readonly string[] } | { kind: "mrz"; mrz: Mrz };

export type IdOutcome =
  | { kind: "read"; document: Document }
  /** The photo shows no CAN: take another. */
  | { kind: "no-can" }
  | { kind: "failed"; problem: string }
  | { kind: "stopped" };

export type IdHooks = {
  /** Whether the read should end now: checked after every call. */
  stopped: () => boolean;
  /** The photo gave these candidates; the plugin now waits for the card. */
  found: (cans: readonly string[]) => void;
};

export const identify = async (emrtd: Emrtd, photo: Uint8Array, hooks: IdHooks): Promise<IdOutcome> => {
  const found = await emrtd.findCan(photo);
  if (hooks.stopped()) return { kind: "stopped" };
  if (found.isErr()) {
    return {
      kind: "failed",
      problem: found.match({ Ok: () => "", Err: (error) => `The photo can't be read: ${error}` }),
    };
  }
  const cans = found.unwrapOr([]);
  if (cans.length === 0) return { kind: "no-can" };
  hooks.found(cans);
  return readWith(emrtd, { kind: "can", cans }, hooks);
};

/** A CAN as typed: six digits, spaces ignored; undefined for anything else. */
export const canOf = (typed: string): string | undefined => {
  const can = typed.replaceAll(/\s/g, "");
  return /^\d{6}$/.test(can) ? can : undefined;
};

/** A document number as typed: letters and digits, spaces and filler `<` ignored, at most nine. */
export const documentNumberOf = (typed: string): string | undefined => {
  const number = typed.replaceAll(/[\s<]/g, "").toUpperCase();
  return /^[A-Z0-9]{1,9}$/.test(number) ? number : undefined;
};

/**
 * A date as typed, as the MRZ writes it (YYMMDD): YYYY-MM-DD, YYYYMMDD or
 * YYMMDD, with any of `-./` or spaces between the parts.
 */
export const mrzDateOf = (typed: string): string | undefined => {
  const digits = typed.replaceAll(/[\s./-]/g, "");
  if (!/^(\d{6}|\d{8})$/.test(digits)) return undefined;
  const date = digits.slice(-6);
  const month = Number(date.slice(2, 4));
  const day = Number(date.slice(4, 6));
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? date : undefined;
};

/** The MRZ fields as typed; undefined unless all three read. */
export const mrzOf = (document: string, birth: string, expiry: string): Mrz | undefined => {
  const fields = { document: documentNumberOf(document), birth: mrzDateOf(birth), expiry: mrzDateOf(expiry) };
  return fields.document && fields.birth && fields.expiry
    ? { document: fields.document, birth: fields.birth, expiry: fields.expiry }
    : undefined;
};

/** Wait for the card and open its chip with `key`. */
export const readWith = async (emrtd: Emrtd, key: Key, hooks: Pick<IdHooks, "stopped">): Promise<IdOutcome> => {
  const read = key.kind === "can" ? await emrtd.readDocument(key.cans) : await emrtd.readDocumentMrz([key.mrz]);
  if (hooks.stopped()) return { kind: "stopped" };
  return read.match<IdOutcome>({
    Ok: (document) => ({ kind: "read", document }),
    Err: ({ refusal, message }) => {
      switch (refusal) {
        case Refusal.WrongCan:
          return {
            kind: "failed",
            problem: `The chip refused ${key.kind === "can" ? key.cans.join(", ") : "that CAN"}. Check the CAN on the card's front and try again.`,
          };
        case Refusal.WrongMrz:
          return {
            kind: "failed",
            problem: "The chip refused those MRZ details. Check the document number and both dates, and try again.",
          };
        case Refusal.NoCard:
          return {
            kind: "failed",
            problem: "No card came to the reader. Try again, and hold the card still on the back of the phone.",
          };
        case Refusal.Failed:
          return { kind: "failed", problem: `The chip can't be read: ${message}` };
      }
    },
  });
};

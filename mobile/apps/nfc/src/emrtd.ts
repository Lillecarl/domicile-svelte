/**
 * plugd's eMRTD plugin (dev.lillecarl.plugd.Emrtd1) on the system bus: it
 * finds the CAN on a photo of an ID card, and opens the chip with it. The
 * plugin takes the reader from the nfc plugin itself, on its own bus
 * connection, so no scan may hold the reader while it reads.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";

import { type Holder, holderOf } from "./holder";
import { type Verdict, verdictOf } from "./verdict";
import { bytesOf, variant } from "./wire";

export const SERVICE = "dev.lillecarl.plugd.Emrtd";
export const PATH = "/dev/lillecarl/plugd/emrtd";
export const INTERFACE = "dev.lillecarl.plugd.Emrtd1";
const WRONG_CAN = `${INTERFACE}.Error.WrongCan`;
const WRONG_MRZ = `${INTERFACE}.Error.WrongMrz`;
// The plugin passes the nfc plugin's error on in its own message.
const NO_TAG = "dev.lillecarl.plugd.Nfc1.Error.NoTag";

/**
 * What the chip holds, by file name (EF.COM, EF.SOD, DG1, ...), the
 * plugin's verdict on it, and the holder's details it decoded from DG1,
 * DG2 and DG7.
 */
export type Document = {
  opened: Opened;
  files: ReadonlyMap<string, Uint8Array>;
  verdict: Verdict;
  holder: Holder;
};

/** The MRZ fields that open a chip: the document number and the dates of birth and expiry, as YYMMDD. */
export type Mrz = { document: string; birth: string; expiry: string };

/** What opened the chip: one of the CANs or MRZs the read was given. */
export type Opened = { kind: "can"; can: string } | { kind: "mrz"; mrz: Mrz };

export enum Refusal {
  /** No candidate opened the chip. */
  WrongCan = "wrong-can",
  WrongMrz = "wrong-mrz",
  /** No card came to the reader in time. */
  NoCard = "no-card",
  Failed = "failed",
}

export type Problem = { refusal: Refusal; message: string };

export type Emrtd = {
  /** The CAN candidates on a photo of a card's front, likeliest first; empty when none. */
  findCan(image: Uint8Array): Promise<Result<string[], string>>;
  /** Wait for a card on the reader and open its chip with the first candidate that works. */
  readDocument(cans: readonly string[]): Promise<Result<Document, Problem>>;
  /** The same with MRZ candidates, for passports and cards that have no CAN. */
  readDocumentMrz(candidates: readonly Mrz[]): Promise<Result<Document, Problem>>;
};

const openedOf = (dict: unknown): Opened | undefined => {
  const can = variant(dict, "can");
  if (typeof can === "string") return { kind: "can", can };
  const mrz = variant(dict, "mrz");
  if (!Array.isArray(mrz) || mrz.length !== 3 || !mrz.every((field) => typeof field === "string")) return undefined;
  const [document, birth, expiry] = mrz as [string, string, string];
  return { kind: "mrz", mrz: { document, birth, expiry } };
};

/**
 * ReadDocument's and ReadDocumentMrz's answer, an `a{sv}` of `can` (`s`) or
 * `mrz` (`(sss)`), `files` (`a{say}`), `verdict` (`a{sv}`) and `holder`
 * (`a{sv}`, empty from a plugin that predates it).
 */
export const documentOf = (body: readonly unknown[]): Document | undefined => {
  const [dict] = body;
  const opened = openedOf(dict);
  const held = variant(dict, "files");
  const verdict = verdictOf(variant(dict, "verdict"));
  if (opened === undefined || typeof held !== "object" || held === null || verdict === undefined) return undefined;
  const files = new Map<string, Uint8Array>();
  for (const [name, value] of Object.entries(held)) {
    const bytes = bytesOf(value);
    if (bytes === undefined) return undefined;
    files.set(name, bytes);
  }
  return { opened, files, verdict, holder: holderOf(variant(dict, "holder")) };
};

/** FindCan's answer, an `as`. */
export const cansOf = (body: readonly unknown[]): string[] | undefined => {
  const [cans] = body;
  return Array.isArray(cans) && cans.every((each) => typeof each === "string") ? cans : undefined;
};

/** A D-Bus error as a refusal: the error's name leads its message. */
export const problemOf = (message: string): Problem => {
  if (message.startsWith(WRONG_CAN)) return { refusal: Refusal.WrongCan, message };
  if (message.startsWith(WRONG_MRZ)) return { refusal: Refusal.WrongMrz, message };
  if (message.includes(NO_TAG)) return { refusal: Refusal.NoCard, message };
  return { refusal: Refusal.Failed, message };
};

export const plugdEmrtd = (bus: Pick<Dbus, "call">): Emrtd => {
  const call = (member: string, signature: string, body: readonly unknown[]) =>
    bus.call({ bus: Bus.System, destination: SERVICE, path: PATH, interface: INTERFACE, member, signature, body });
  const read = async (
    member: string,
    signature: string,
    body: readonly unknown[],
  ): Promise<Result<Document, Problem>> =>
    (await call(member, signature, body)).match({
      Ok: ({ body: answer }) => {
        const document = documentOf(answer);
        return document === undefined
          ? Err({ refusal: Refusal.Failed, message: `the plugin answered ${member} with something else` })
          : Ok(document);
      },
      Err: (error) => Err(problemOf(error.message)),
    });
  return {
    findCan: async (image) =>
      (await call("FindCan", "ay", [Array.from(image)])).match({
        Ok: ({ body }) => {
          const cans = cansOf(body);
          return cans === undefined ? Err("the plugin answered FindCan with something else") : Ok(cans);
        },
        Err: (error) => Err(error.message),
      }),
    readDocument: async (cans) => read("ReadDocument", "as", [[...cans]]),
    readDocumentMrz: async (candidates) =>
      read("ReadDocumentMrz", "a(sss)", [candidates.map(({ document, birth, expiry }) => [document, birth, expiry])]),
  };
};

/**
 * The holder's details, as plugd's eMRTD plugin decodes them from the chip:
 * the MRZ fields, a Swedish personal number, and the face and signature as
 * JPEG. A part the plugin could not decode is absent.
 */
import { bytesOf, variant } from "./wire";

export enum Sex {
  Female = "F",
  Male = "M",
  Unspecified = "X",
}

export type Holder = {
  documentType?: string;
  /** The issuing state's ICAO three-letter code. */
  issuer?: string;
  documentNumber?: string;
  surname?: string;
  givenNames?: string;
  nationality?: string;
  /** YYYY-MM-DD, or the six MRZ characters when a part is unknown. */
  birth?: string;
  sex?: Sex;
  expiry?: string;
  personalNumber?: string;
  face?: Uint8Array;
  signature?: Uint8Array;
};

type Text = Exclude<keyof Holder, "sex" | "face" | "signature">;

const TEXTS: Readonly<Record<Text, string>> = {
  documentType: "document_type",
  issuer: "issuer",
  documentNumber: "document_number",
  surname: "surname",
  givenNames: "given_names",
  nationality: "nationality",
  birth: "birth",
  expiry: "expiry",
  personalNumber: "personal_number",
};

const isSex = (value: unknown): value is Sex =>
  typeof value === "string" && (Object.values(Sex) as string[]).includes(value);

/** The `holder` entry of a read's answer, an `a{sv}`. Entries of another type are left out. */
export const holderOf = (dict: unknown): Holder => {
  const holder: Holder = {};
  for (const [field, key] of Object.entries(TEXTS) as [Text, string][]) {
    const value = variant(dict, key);
    if (typeof value === "string" && value !== "") holder[field] = value;
  }
  const sex = variant(dict, "sex");
  if (isSex(sex)) holder.sex = sex;
  const face = bytesOf(variant(dict, "face"));
  if (face !== undefined && face.length > 0) holder.face = face;
  const signature = bytesOf(variant(dict, "signature"));
  if (signature !== undefined && signature.length > 0) holder.signature = signature;
  return holder;
};

export const SEXES: Readonly<Record<Sex, string>> = {
  [Sex.Female]: "Female",
  [Sex.Male]: "Male",
  [Sex.Unspecified]: "Unspecified",
};

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const dateOf = (iso: string): Date | undefined => {
  const match = DATE.exec(iso);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
};

/** Whole years from *birth* to *today*; undefined for a date with unknown parts. */
export const ageOf = (birth: string, today: Date): number | undefined => {
  const born = dateOf(birth);
  if (born === undefined) return undefined;
  const birthday = new Date(today.getFullYear(), born.getMonth(), born.getDate());
  return today.getFullYear() - born.getFullYear() - (today < birthday ? 1 : 0);
};

/** Whether the document expired before *today*; false when the date does not parse. */
export const expired = (expiry: string, today: Date): boolean => {
  const end = dateOf(expiry);
  if (end === undefined) return false;
  return end < new Date(today.getFullYear(), today.getMonth(), today.getDate());
};

/** An MRZ name, written in capitals, as a person writes it: "ANNA MARIA" reads "Anna Maria". */
export const nameCase = (name: string): string =>
  name.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());

/** A data URL that an `<img>` shows a JPEG from. */
export const jpegUrl = (jpeg: Uint8Array): string => {
  let binary = "";
  for (let at = 0; at < jpeg.length; at += 0x8000) binary += String.fromCharCode(...jpeg.subarray(at, at + 0x8000));
  return `data:image/jpeg;base64,${btoa(binary)}`;
};

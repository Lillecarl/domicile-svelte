/** A card's kind in words, from NCI's protocol and technology codes. */
import { Protocol, type Tag, Technology } from "./reader";

const PROTOCOLS: Record<Protocol, string> = {
  [Protocol.T1T]: "NFC Forum Type 1 tag",
  [Protocol.T2T]: "NFC Forum Type 2 tag (MIFARE Ultralight, NTAG)",
  [Protocol.T3T]: "FeliCa",
  [Protocol.IsoDep]: "Smart card (ISO-DEP)",
  [Protocol.NfcDep]: "NFC peer (NFC-DEP)",
  [Protocol.T5T]: "Vicinity tag (ISO 15693)",
};

const TECHNOLOGIES: Record<Technology, string> = {
  [Technology.A]: "NFC-A",
  [Technology.B]: "NFC-B",
  [Technology.F]: "NFC-F",
  [Technology.V]: "NFC-V",
};

export const kindOf = (tag: Tag): string =>
  `${PROTOCOLS[tag.protocol] ?? `protocol ${tag.protocol}`}, ${TECHNOLOGIES[tag.technology] ?? `technology ${tag.technology}`}`;

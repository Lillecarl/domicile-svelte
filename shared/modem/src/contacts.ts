/**
 * Contacts from a vdir: a folder per address book, a vCard per contact, as
 * vdirsyncer keeps them in sync with a CardDAV server and khard edits them.
 */
import { sameNumber } from "./numbers";

/** The vdir, from the home. */
export const CONTACTS = ".local/share/contacts";

export type Contact = {
  name: string;
  numbers: readonly string[];
};

const unescape = (value: string): string =>
  value.replace(/\\([\\,;nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));

/** Each contact in `vcf`, which may hold several vCards. */
export const parseVcards = (vcf: string): Contact[] => {
  // A line that starts with a space or a tab continues the line before (RFC 6350 3.2).
  const lines = vcf.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const contacts: Contact[] = [];
  let name = "";
  let structured = "";
  let numbers: string[] = [];
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon === -1) {
      continue;
    }
    const [property = ""] = line.slice(0, colon).split(";");
    // A property may carry a group prefix, such as "item1.TEL".
    const key = property.slice(property.lastIndexOf(".") + 1).toUpperCase();
    const value = line.slice(colon + 1);
    if (key === "BEGIN" && value.toUpperCase() === "VCARD") {
      name = "";
      structured = "";
      numbers = [];
    } else if (key === "FN") {
      name = unescape(value).trim();
    } else if (key === "N") {
      const [family = "", given = ""] = value.split(";").map(unescape);
      structured = [given, family].filter((part) => part !== "").join(" ");
    } else if (key === "TEL") {
      const number = value.replace(/^tel:/i, "").trim();
      if (number !== "") {
        numbers.push(number);
      }
    } else if (key === "END" && value.toUpperCase() === "VCARD") {
      const shown = name || structured || numbers[0] || "";
      if (shown !== "") {
        contacts.push({ name: shown, numbers });
      }
    }
  }
  return contacts;
};

/** The contact with `number`, if any has it. */
export const contactFor = (contacts: readonly Contact[], number: string): Contact | undefined =>
  contacts.find((contact) => contact.numbers.some((each) => sameNumber(each, number)));

/** Contacts sorted by name, as a list shows them. */
export const byName = (contacts: readonly Contact[]): Contact[] =>
  [...contacts].sort((a, b) => a.name.localeCompare(b.name));

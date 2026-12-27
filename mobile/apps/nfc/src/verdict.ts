/**
 * Passive Authentication's verdict, as plugd's eMRTD plugin sends it with
 * ReadDocument: is the chip's data what the issuing country signed?
 */
import { variant } from "./wire";

export enum Authenticity {
  Valid = "valid",
  Invalid = "invalid",
  /** Nothing failed, but a check could not run: no current revocation list, say. */
  Incomplete = "incomplete",
}

export enum CheckState {
  Pass = "pass",
  Fail = "fail",
  Skipped = "skipped",
}

export type Check = { step: string; state: CheckState; detail: string };

export type Verdict = {
  authenticity: Authenticity;
  checks: readonly Check[];
  /** The document signer certificate's subject. */
  signer: string;
  /** The subject of the country signing CA that issued it; empty when none did. */
  issuer: string;
};

const STEPS: Readonly<Record<string, string>> = {
  "security-object": "Signed security object",
  "data-groups": "Data matches its signed hashes",
  "signed-digest": "Signed digest",
  signature: "Document signer's signature",
  issuer: "Issued by the country's CA",
  validity: "Certificates valid today",
  revocation: "Signer not revoked",
  chip: "Chip is the original, not a copy",
};

export const stepName = (step: string): string => STEPS[step] ?? step;

export const HEADLINES: Readonly<Record<Authenticity, string>> = {
  [Authenticity.Valid]: "Genuine: the issuing country signed this data, and the chip is the original.",
  [Authenticity.Invalid]: "Not genuine: a check failed.",
  [Authenticity.Incomplete]: "No check failed, but not every check could run.",
};

const isOf =
  <T extends string>(values: Record<string, T>) =>
  (value: unknown): value is T =>
    typeof value === "string" && (Object.values(values) as string[]).includes(value);
const isAuthenticity = isOf(Authenticity);
const isCheckState = isOf(CheckState);

const checkOf = (entry: unknown): Check | undefined => {
  if (!Array.isArray(entry) || entry.length !== 3) return undefined;
  const [step, state, detail]: unknown[] = entry;
  if (typeof step !== "string" || !isCheckState(state) || typeof detail !== "string") return undefined;
  return { step, state, detail };
};

/** The `verdict` entry of ReadDocument's answer, an `a{sv}` of result, checks `a(sss)`, signer and issuer. */
export const verdictOf = (dict: unknown): Verdict | undefined => {
  const authenticity = variant(dict, "result");
  const entries = variant(dict, "checks");
  const signer = variant(dict, "signer");
  const issuer = variant(dict, "issuer");
  if (!isAuthenticity(authenticity) || !Array.isArray(entries)) return undefined;
  if (typeof signer !== "string" || typeof issuer !== "string") return undefined;
  const checks = entries.map(checkOf);
  if (checks.some((check) => check === undefined)) return undefined;
  return { authenticity, checks: checks as Check[], signer, issuer };
};

/** The common name of an RFC 4514 subject, or the whole subject when it has none. */
export const commonName = (subject: string): string => /(?:^|,)CN=([^,]*)/.exec(subject)?.[1] ?? subject;

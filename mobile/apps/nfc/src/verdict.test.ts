import { describe, expect, test } from "bun:test";

import { WIRE_VERDICT as VERDICT } from "./fake";
import { Authenticity, CheckState, commonName, stepName, verdictOf } from "./verdict";

describe("the verdict", () => {
  test("parses every check in order", () => {
    const verdict = verdictOf(VERDICT);
    expect(verdict?.authenticity).toBe(Authenticity.Incomplete);
    expect(verdict?.checks).toEqual([
      { step: "security-object", state: CheckState.Pass, detail: "sha512" },
      { step: "revocation", state: CheckState.Skipped, detail: "no revocation list" },
    ]);
  });

  test("an unknown result or check state is no verdict", () => {
    expect(verdictOf({ ...VERDICT, result: { signature: "s", value: "maybe" } })).toBeUndefined();
    expect(
      verdictOf({ ...VERDICT, checks: { signature: "a(sss)", value: [["issuer", "probably", ""]] } }),
    ).toBeUndefined();
    expect(verdictOf({ ...VERDICT, signer: { signature: "i", value: 1 } })).toBeUndefined();
  });

  test("steps have names, and an unknown step keeps its own", () => {
    expect(stepName("revocation")).toBe("Signer not revoked");
    expect(stepName("chip")).toBe("Chip is the original, not a copy");
    expect(stepName("future-check")).toBe("future-check");
  });

  test("a subject reads as its common name", () => {
    expect(commonName(VERDICT.signer.value)).toBe("Swedish National ID Card Document Signer");
    expect(commonName("O=Nobody,C=XX")).toBe("O=Nobody,C=XX");
  });
});

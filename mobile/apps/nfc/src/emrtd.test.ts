import { Err, Ok } from "@cprussin/option-result";
import { type DbusCall, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { describe, expect, test } from "bun:test";

import { cansOf, documentOf, plugdEmrtd, problemOf, Refusal } from "./emrtd";
import { WIRE_HOLDER, WIRE_VERDICT } from "./fake";
import { Authenticity } from "./verdict";

// ReadDocument's answer as the desktop's bridge writes it: a variant is
// `{ signature, value }`, an `a{say}` an object of number arrays.
const ANSWER = [
  {
    can: { signature: "s", value: "123456" },
    files: { signature: "a{say}", value: { "EF.COM": [0x60, 0x00], "EF.SOD": [0x77] } },
    verdict: { signature: "a{sv}", value: WIRE_VERDICT },
    holder: { signature: "a{sv}", value: WIRE_HOLDER },
  },
];

describe("the plugin's answers", () => {
  test("a document has its CAN and every file", () => {
    const document = documentOf(ANSWER);
    expect(document?.opened).toEqual({ kind: "can", can: "123456" });
    expect([...(document?.files.entries() ?? [])]).toEqual([
      ["EF.COM", Uint8Array.of(0x60, 0x00)],
      ["EF.SOD", Uint8Array.of(0x77)],
    ]);
    expect(document?.verdict.authenticity).toBe(Authenticity.Incomplete);
    expect(document?.holder.surname).toBe("ERIKSSON");
  });

  test("an answer without a holder has an empty one", () => {
    const { holder: _, ...older } = ANSWER[0]!;
    expect(documentOf([older])?.holder).toEqual({});
  });

  test("an answer without a verdict is no document", () => {
    const { verdict: _, ...bare } = ANSWER[0]!;
    expect(documentOf([bare])).toBeUndefined();
  });

  test("an answer of another shape is no document", () => {
    expect(documentOf([{ can: { signature: "s", value: 123456 } }])).toBeUndefined();
    expect(documentOf([{ ...ANSWER[0], files: { signature: "a{ss}", value: { DG1: "P<SWE" } } }])).toBeUndefined();
  });

  test("candidates are a list of strings", () => {
    expect(cansOf([["123456", "654321"]])).toEqual(["123456", "654321"]);
    expect(cansOf([[123456]])).toBeUndefined();
  });

  test("errors are told apart by name", () => {
    expect(problemOf("dev.lillecarl.plugd.Emrtd1.Error.WrongCan: no candidate").refusal).toBe(Refusal.WrongCan);
    expect(
      problemOf(
        "dev.lillecarl.plugd.Emrtd1.Error.Failed: nfc Poll: dev.lillecarl.plugd.Nfc1.Error.NoTag: no card within 15.0 s",
      ).refusal,
    ).toBe(Refusal.NoCard);
    expect(problemOf("dev.lillecarl.plugd.Emrtd1.Error.Failed: the chip left").refusal).toBe(Refusal.Failed);
  });
});

describe("the client", () => {
  test("sends the photo as bytes and the candidates as strings", async () => {
    const calls: DbusCall[] = [];
    const emrtd = plugdEmrtd({
      call: async (call) => {
        calls.push(call);
        return Ok({
          signature: call.member === "FindCan" ? "as" : "a{sv}",
          body: call.member === "FindCan" ? [["1"]] : ANSWER,
        });
      },
    });
    expect((await emrtd.findCan(Uint8Array.of(0xff, 0xd8))).unwrapOr([])).toEqual(["1"]);
    expect((await emrtd.readDocument(["123456"])).isOk()).toBe(true);
    expect(calls.map(({ member, signature, body }) => [member, signature, body])).toEqual([
      ["FindCan", "ay", [[0xff, 0xd8]]],
      ["ReadDocument", "as", [["123456"]]],
    ]);
  });

  test("a refused read carries its refusal", async () => {
    const emrtd = plugdEmrtd({
      call: async () =>
        Err({
          kind: SystemErrorKind.Dbus,
          message: "dev.lillecarl.plugd.Emrtd1.Error.WrongCan: no candidate opened the chip",
        }),
    });
    const read = await emrtd.readDocument(["000000"]);
    expect(read.match({ Ok: () => undefined, Err: ({ refusal }) => refusal })).toBe(Refusal.WrongCan);
  });
});

describe("MRZ reads", () => {
  const { can: _, ...rest } = ANSWER[0]!;
  const MRZ_ANSWER = [{ ...rest, mrz: { signature: "(sss)", value: ["L898902C", "690806", "940623"] } }];

  test("an answer names the MRZ that opened the chip", () => {
    expect(documentOf(MRZ_ANSWER)?.opened).toEqual({
      kind: "mrz",
      mrz: { document: "L898902C", birth: "690806", expiry: "940623" },
    });
    expect(problemOf("dev.lillecarl.plugd.Emrtd1.Error.WrongMrz: none").refusal).toBe(Refusal.WrongMrz);
  });

  test("the client sends the candidates as structs", async () => {
    const calls: DbusCall[] = [];
    const emrtd = plugdEmrtd({
      call: async (call) => {
        calls.push(call);
        return Ok({ signature: "a{sv}", body: MRZ_ANSWER });
      },
    });
    const read = await emrtd.readDocumentMrz([{ document: "L898902C", birth: "690806", expiry: "940623" }]);
    expect(read.isOk()).toBe(true);
    expect(calls.map(({ member, signature, body }) => [member, signature, body])).toEqual([
      ["ReadDocumentMrz", "a(sss)", [[["L898902C", "690806", "940623"]]]],
    ]);
  });
});

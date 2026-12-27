import { Err, None, Ok, type Option, type Result } from "@cprussin/option-result";
import { describe, expect, test } from "bun:test";

import { fakeReader, SAMPLE_NDEF } from "./fake";
import type { Reader, Tag } from "./reader";
import { scan } from "./scan";

const UID = Uint8Array.of(0x04, 0x6f, 0x3a, 0xb2);
const running = { stopped: () => false, found: () => undefined };

describe("a scan", () => {
  test("reads the card and gives the reader back", async () => {
    const reader = fakeReader({ uid: UID, ndef: SAMPLE_NDEF });
    const found: Tag[] = [];
    const outcome = await scan(reader, { ...running, found: (tag) => found.push(tag) });
    expect(outcome.kind).toBe("done");
    expect(outcome.kind === "done" && outcome.card.ndef?.length).toBe(2);
    expect(found.map((tag) => tag.uid)).toEqual([UID]);
    expect(reader.held).toBe(false);
  });

  test("with no card gives up and gives the reader back", async () => {
    const reader = fakeReader(undefined);
    const outcome = await scan(reader, running);
    expect(outcome).toEqual({ kind: "failed", problem: "No card in 30 seconds." });
    expect(reader.held).toBe(false);
  });

  test("stopped while waiting ends without a problem and gives the reader back", async () => {
    const reader = fakeReader(undefined);
    let polls = 0;
    const counting: Reader = {
      ...reader,
      poll: async (seconds): Promise<Result<Option<Tag>, string>> => {
        polls += 1;
        return reader.poll(seconds);
      },
    };
    const outcome = await scan(counting, { ...running, stopped: () => polls >= 2 });
    expect(outcome).toEqual({ kind: "stopped" });
    expect(polls).toBe(2);
    expect(reader.held).toBe(false);
  });

  test("a reader that will not open is a problem, with nothing to give back", async () => {
    const released: boolean[] = [];
    const reader: Reader = {
      acquire: async () => Err("org.freedesktop.DBus.Error.AccessDenied"),
      poll: async () => Ok(None<Tag>()),
      transceive: async () => Err("no card"),
      release: async () => {
        released.push(true);
        return Ok(true);
      },
    };
    const outcome = await scan(reader, running);
    expect(outcome.kind === "failed" && outcome.problem).toContain("AccessDenied");
    expect(released).toEqual([]);
  });
});

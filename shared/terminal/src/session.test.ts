import { describe, expect, it } from "bun:test";

import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Exit, SystemError, TerminalOptions, TerminalProcess, TerminalSize } from "@domicile-desktop/sdk/system";
import { Signal, SystemErrorKind } from "@domicile-desktop/sdk/system";

import { endedLine, SHELL, SHELL_ENV, Session } from "./session";

/** A process whose output the test pushes and whose end the test chooses. */
const fakeProcess = () => {
  const typed: string[] = [];
  const sizes: TerminalSize[] = [];
  const signals: (Signal | undefined)[] = [];
  let push!: (chunk: Uint8Array) => void;
  let finish!: () => void;
  let settle!: (exit: Result<Exit, SystemError>) => void;
  const output = new ReadableStream<Uint8Array>({
    start: (controller) => {
      push = (chunk) => controller.enqueue(chunk);
      finish = () => controller.close();
    },
  });
  const exited = new Promise<Result<Exit, SystemError>>((resolve) => (settle = resolve));
  const process: TerminalProcess = {
    exited,
    kill: (signal) => signals.push(signal),
    output,
    resize: (size) => sizes.push(size),
    write: (data) => typed.push(typeof data === "string" ? data : new TextDecoder().decode(data)),
  };
  const end = (exit: Exit) => {
    finish();
    settle(Ok(exit));
  };
  return { end, process, push, signals, sizes, typed };
};

const fakeScreen = () => {
  const written: string[] = [];
  return {
    screen: {
      size: () => ({ cols: 80, rows: 24 }),
      write: (data: Uint8Array | string) =>
        written.push(typeof data === "string" ? data : new TextDecoder().decode(data)),
    },
    written,
  };
};

describe("Session", () => {
  it("starts the login shell at the screen's size and draws its output", async () => {
    const fake = fakeProcess();
    const { screen, written } = fakeScreen();
    const asked: [readonly string[], TerminalOptions][] = [];
    const session = new Session(async (argv, options) => {
      asked.push([argv, options]);
      return Ok(fake.process);
    }, screen);

    const opened = session.open();
    await Promise.resolve();
    await Promise.resolve();
    fake.push(new TextEncoder().encode("$ "));
    session.type("ls\r");
    session.resize({ cols: 100, rows: 30 });
    fake.end({ code: 0, signal: undefined });
    await opened;

    expect(asked).toStrictEqual([[SHELL, { env: SHELL_ENV, size: { cols: 80, rows: 24 } }]]);
    expect(fake.typed).toStrictEqual(["ls\r"]);
    expect(fake.sizes).toStrictEqual([
      { cols: 80, rows: 24 },
      { cols: 100, rows: 30 },
    ]);
    expect(written).toStrictEqual(["$ ", endedLine(Ok({ code: 0, signal: undefined }))]);
    expect(session.running).toBe(false);
  });

  it("starts a new shell on a key after the last one ended", async () => {
    let starts = 0;
    const { screen } = fakeScreen();
    const session = new Session(async () => {
      starts += 1;
      const fake = fakeProcess();
      fake.end({ code: 1, signal: undefined });
      return Ok(fake.process);
    }, screen);

    await session.open();
    session.type("x");
    await Promise.resolve();

    expect(starts).toBe(2);
  });

  it("types what came while a shell started into that shell, after the size", async () => {
    const fake = fakeProcess();
    const { screen } = fakeScreen();
    let started!: () => void;
    const session = new Session(
      () =>
        new Promise((resolve) => {
          started = () => resolve(Ok(fake.process));
        }),
      screen,
    );

    const opened = session.open();
    session.type("ec");
    session.type("ho\r");
    started();
    await Promise.resolve();
    await Promise.resolve();
    fake.end({ code: 0, signal: undefined });
    await opened;

    expect(fake.sizes).toStrictEqual([{ cols: 80, rows: 24 }]);
    expect(fake.typed).toStrictEqual(["ec", "ho\r"]);
  });

  it("says why when the shell does not start", async () => {
    const { screen, written } = fakeScreen();
    const session = new Session(async () => Err({ kind: SystemErrorKind.NotFound, message: "No such file" }), screen);

    await session.open();

    expect(written).toStrictEqual(["[the shell did not start: No such file; press a key to try again]\r\n"]);
  });

  it("hangs the shell up on close, and draws nothing after", async () => {
    const fake = fakeProcess();
    const { screen, written } = fakeScreen();
    const session = new Session(async () => Ok(fake.process), screen);

    const opened = session.open();
    await Promise.resolve();
    await Promise.resolve();
    session.close();
    fake.end({ code: undefined, signal: 1 });
    await opened;

    expect(fake.signals).toStrictEqual([Signal.Hup]);
    expect(written).toStrictEqual([]);
  });
});

describe("endedLine", () => {
  it("names the exit code, or the signal", () => {
    expect(endedLine(Ok({ code: 2, signal: undefined }))).toContain("exited 2");
    expect(endedLine(Ok({ code: undefined, signal: 9 }))).toContain("killed by signal 9");
  });
});

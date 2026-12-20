import type { Result } from "@cprussin/option-result";
import type { Exit, SystemError, TerminalOptions, TerminalProcess, TerminalSize } from "@domicile-desktop/sdk/system";
import { Signal } from "@domicile-desktop/sdk/system";

/** How the app starts a program on a terminal: `processes.terminal`. */
export type Start = (
  argv: readonly string[],
  options: TerminalOptions,
) => Promise<Result<TerminalProcess, SystemError>>;

/** What the session draws on and reads its size from: the xterm. */
export type Screen = {
  write: (data: Uint8Array | string) => void;
  size: () => TerminalSize;
};

/**
 * The user's login shell. The compositor runs no shell itself, and its
 * environment carries `SHELL` from the login; `/bin/sh` is there on every
 * distribution, NixOS included.
 */
export const SHELL: readonly string[] = ["/bin/sh", "-c", 'exec "${SHELL:-/bin/sh}" -l'];

/** xterm.js speaks xterm's sequences and draws 24-bit color. */
export const SHELL_ENV: Readonly<Record<string, string>> = { TERM: "xterm-256color", COLORTERM: "truecolor" };

/** The line shown when the shell ends, as a terminal emulator that stays open shows it. */
export const endedLine = (exit: Result<Exit, SystemError>): string =>
  exit.match({
    Ok: ({ code, signal }) =>
      `\r\n[${code === undefined ? `killed by signal ${signal}` : `exited ${code}`}; press a key to start again]\r\n`,
    Err: (error) => `\r\n[${error.message}; press a key to start again]\r\n`,
  });

/**
 * One shell on one screen. A key typed after the shell ended starts a new
 * one, so the window stays useful.
 */
export class Session {
  #start: Start;
  #screen: Screen;
  #process: TerminalProcess | undefined;
  #starting = false;
  #closed = false;
  /** What was typed while a shell was starting, for that shell. */
  #pending: string[] = [];

  constructor(start: Start, screen: Screen) {
    this.#start = start;
    this.#screen = screen;
  }

  get running(): boolean {
    return this.#process !== undefined;
  }

  /** Start the shell; resolves once it has ended. */
  async open(): Promise<void> {
    if (this.#starting || this.#process !== undefined || this.#closed) {
      return;
    }
    this.#starting = true;
    const started = await this.#start(SHELL, { env: SHELL_ENV, size: this.#screen.size() });
    this.#starting = false;
    const process = started.match({
      Ok: (process) => process,
      Err: (error) => {
        this.#screen.write(`[the shell did not start: ${error.message}; press a key to try again]\r\n`);
        return undefined;
      },
    });
    if (process === undefined) {
      return;
    }
    this.#process = process;
    if (this.#closed) {
      process.kill(Signal.Hup);
    }
    // The screen may have changed size, and keys may have come, while it started.
    process.resize(this.#screen.size());
    for (const data of this.#pending.splice(0)) {
      process.write(data);
    }
    for await (const chunk of process.output) {
      this.#screen.write(chunk);
    }
    const exit = await process.exited;
    this.#process = undefined;
    if (!this.#closed) {
      this.#screen.write(endedLine(exit));
    }
  }

  /**
   * Type `data` on the shell. While one starts, it waits for it; after the
   * last one ended, the key starts a new one and is not typed.
   */
  type(data: string): void {
    if (this.#process !== undefined) {
      this.#process.write(data);
    } else if (this.#starting) {
      this.#pending.push(data);
    } else {
      void this.open();
    }
  }

  resize(size: TerminalSize): void {
    this.#process?.resize(size);
  }

  /** Hang up, as closing a terminal window does: the shell passes it on to its jobs. */
  close(): void {
    this.#closed = true;
    this.#process?.kill(Signal.Hup);
  }
}

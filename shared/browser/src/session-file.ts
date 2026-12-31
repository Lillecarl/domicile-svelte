/**
 * The files the shell keeps its state in, under ~/.local/state: the session,
 * and the browsing history. Not localStorage, which the engine writes to disk
 * about once a minute: a crash would lose the last changes.
 *
 * File calls are refused while the desktop is locked, so each waits for it to
 * unlock.
 */
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import type { Session } from "@domicile-desktop/sdk/desktop/session";
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { STATE_DIRECTORY } from "@domicile-svelte/svelte";

// Each made in turn: a call makes one directory.
const DIRECTORIES = [".local", ".local/state", STATE_DIRECTORY];
const pathOf = (name: string) => `${DIRECTORIES.at(-1)}/${name}`;

type Kept = Pick<Files, "createDir" | "readText" | "write">;
type Lock = Pick<Session, "locked" | "on">;

const unlocked = (lock: Lock): Promise<void> =>
  lock.locked === false
    ? Promise.resolve()
    : new Promise((resolve) => {
        const stop = lock.on("lockchange", () => {
          if (lock.locked === false) {
            stop();
            resolve();
          }
        });
      });

/** File `name`'s saved text, or `null` for none. Throws for a file that cannot be read. */
export const readState = async (files: Kept, lock: Lock, name: string): Promise<string | null> => {
  const path = pathOf(name);
  for (;;) {
    await unlocked(lock);
    const read = (await files.readText(path)).match<{ text: string | null } | { error: SystemError }>({
      Ok: (text) => ({ text }),
      Err: (error) => (error.kind === SystemErrorKind.NotFound ? { text: null } : { error }),
    });
    if ("text" in read) {
      return read.text;
    }
    if (read.error.kind !== SystemErrorKind.Locked) {
      throw new Error(`${path}: ${read.error.message}`);
    }
  }
};

/** A writer to file `name` of the text last asked for, one write at a time. Its promise settles once that text is on disk, or failed. */
export const stateWriter = (
  files: Kept,
  lock: Lock,
  name: string,
  failed: (error: unknown) => void,
): ((text: string) => Promise<void>) => {
  const path = pathOf(name);
  let wanted: string | undefined;
  let written: string | undefined;
  let running: Promise<void> | undefined;

  const write = async (text: string): Promise<void> => {
    const outcome = async () =>
      (await files.write(path, text)).match<SystemError | undefined>({ Ok: () => undefined, Err: (error) => error });
    let error = await outcome();
    if (error?.kind === SystemErrorKind.NotFound) {
      for (const directory of DIRECTORIES) {
        // Those there already fail, and a real failure fails the write too.
        await files.createDir(directory);
      }
      error = await outcome();
    }
    if (error === undefined) {
      written = text;
    } else if (error.kind !== SystemErrorKind.Locked) {
      // Not again until something changes.
      written = text;
      failed(new Error(`${path}: ${error.message}`));
    }
  };

  const run = async (): Promise<void> => {
    try {
      while (wanted !== undefined && wanted !== written) {
        await unlocked(lock);
        await write(wanted);
      }
    } catch (error) {
      failed(error);
    } finally {
      running = undefined;
    }
  };

  return (text) => {
    wanted = text;
    if (running === undefined && text === written) {
      // Such a run ends before it returns: kept as `running`, it would hold back each later write.
      return Promise.resolve();
    }
    running ??= run();
    return running;
  };
};

export const readSession = (files: Kept, lock: Lock): Promise<string | null> => readState(files, lock, "session.json");

export const sessionWriter = (
  files: Kept,
  lock: Lock,
  failed: (error: unknown) => void,
): ((text: string) => Promise<void>) => stateWriter(files, lock, "session.json", failed);

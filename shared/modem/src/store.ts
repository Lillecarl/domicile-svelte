/** The message and call logs on disk, through the desktop's file calls. */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { FileType, ListenedKind, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { failed, rerun, Timers } from "@domicile-svelte/svelte";

import { type Contact, CONTACTS, parseVcards } from "./contacts";
import { CALLS, type CallRecord, type Message, MESSAGES, parseCalls, parseMessages, RECEIVED } from "./logs";

export type LogFiles = Pick<Files, "readText" | "write" | "createDir">;

const DIR = ".local/share/domicile";

/**
 * A log's entries; empty when there is no file yet. An `Err` for a file that
 * is not a log, which the app must then not write over.
 */
const load = async <T>(
  files: LogFiles,
  path: string,
  parse: (json: string) => T[] | undefined,
): Promise<Result<T[], SystemError>> =>
  (await files.readText(path)).match({
    Ok: (json) => {
      const parsed = parse(json);
      return parsed === undefined
        ? Err<T[], SystemError>({ kind: SystemErrorKind.Other, message: `~/${path} is not a log` })
        : Ok<T[], SystemError>(parsed);
    },
    Err: (error) => (error.kind === SystemErrorKind.NotFound ? Ok<T[], SystemError>([]) : Err<T[], SystemError>(error)),
  });

// Fails AlreadyExists after the first time, which is fine.
const makeDir = async (files: Pick<LogFiles, "createDir">) => {
  await files.createDir(".local/share");
  await files.createDir(DIR);
};

const save = async (files: LogFiles, path: string, entries: readonly unknown[]) => {
  await makeDir(files);
  return files.write(path, `${JSON.stringify(entries, undefined, 1)}\n`);
};

/** Every contact in the vdir's address books; none when there is no vdir. */
export const loadContacts = async (files: Pick<Files, "readDir" | "readText">): Promise<Contact[]> => {
  const names = async (path: string, type: FileType) =>
    (await files.readDir(path)).match({
      Ok: (entries) =>
        entries
          .filter(({ fileType }) => fileType === type || fileType === FileType.Symlink)
          .map(({ name }) => `${path}/${name}`),
      Err: () => [],
    });
  const books = await names(CONTACTS, FileType.Directory);
  const cards = (await Promise.all(books.map((book) => names(book, FileType.File))))
    .flat()
    .filter((path) => path.endsWith(".vcf"));
  const read = await Promise.all(cards.map(async (path) => (await files.readText(path)).unwrapOr("")));
  return read.flatMap(parseVcards);
};

export const loadMessages = (files: LogFiles) => load(files, MESSAGES, parseMessages);
export const saveMessages = (files: LogFiles, log: readonly Message[]) => save(files, MESSAGES, log);
export const loadReceived = (files: LogFiles) => load(files, RECEIVED, parseMessages);
export const saveReceived = (files: LogFiles, log: readonly Message[]) => save(files, RECEIVED, log);
export const loadCalls = (files: LogFiles) => load(files, CALLS, parseCalls);

/** Adds `records` to the call log as it is on disk now, and gives the whole: the shell and the Phone app both write it. */
export const appendCalls = async (
  files: LogFiles,
  records: readonly CallRecord[],
): Promise<Result<CallRecord[], SystemError>> =>
  (await loadCalls(files)).andThenAsync(async (log) => {
    const all = [...log, ...records];
    return (await save(files, CALLS, all)).map(() => all);
  });

/**
 * Calls `onLog` with the log at `path` now and after each change to it, and
 * returns a function that stops. A watch that is refused, as on a locked
 * desk, or that ends starts again after `retryMs`.
 */
const watchLog = <T>(
  files: LogFiles & Pick<Files, "watch">,
  path: string,
  parse: (json: string) => T[] | undefined,
  onLog: (log: Result<T[], SystemError>) => void,
  retryMs: number,
): (() => void) => {
  let stopped = false;
  let stop: () => void = () => undefined;
  const timers = new Timers();
  const report = failed(`[modem] the log ~/${path}`);
  const read = rerun(async () => {
    const log = await load(files, path, parse);
    if (!stopped) {
      onLog(log);
    }
  }, report);
  const begin = async (): Promise<void> => {
    await makeDir(files);
    const watching = await files.watch(DIR);
    // After the watch, so that no write between the two is missed.
    read();
    await watching.match({
      Err: async () => undefined,
      Ok: async (listening) => {
        stop = listening.stop;
        if (stopped) {
          stop();
        }
        const reader = listening.items.getReader();
        for (let next = await reader.read(); !next.done && !stopped; next = await reader.read()) {
          if (next.value.kind === ListenedKind.Missed || next.value.item.endsWith(`/${path}`)) {
            read();
          }
        }
      },
    });
  };
  const run = (): void => {
    void begin()
      .catch(report)
      .then(() => {
        if (!stopped) {
          timers.after(retryMs, run);
        }
      });
  };
  run();
  return () => {
    stopped = true;
    timers.end();
    stop();
  };
};

const watcher =
  <T>(path: string, parse: (json: string) => T[] | undefined) =>
  (
    files: LogFiles & Pick<Files, "watch">,
    onLog: (log: Result<T[], SystemError>) => void,
    retryMs = 3000,
  ): (() => void) =>
    watchLog(files, path, parse, onLog, retryMs);

/** {@link watchLog} of the call log. */
export const watchCallLog = watcher(CALLS, parseCalls);
/** {@link watchLog} of the message log. */
export const watchMessages = watcher(MESSAGES, parseMessages);
/** {@link watchLog} of the texts that wait for the message log. */
export const watchReceived = watcher(RECEIVED, parseMessages);

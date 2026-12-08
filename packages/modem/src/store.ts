/** The message and call logs on disk, through the desktop's file calls. */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { FileType, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

import { type Contact, CONTACTS, parseVcards } from "./contacts";
import { CALLS, type CallRecord, type Message, MESSAGES, parseCalls, parseMessages } from "./logs";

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

const save = async (files: LogFiles, path: string, entries: readonly unknown[]) => {
  // Fails AlreadyExists after the first time, which is fine.
  await files.createDir(".local/share");
  await files.createDir(DIR);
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
export const loadCalls = (files: LogFiles) => load(files, CALLS, parseCalls);
export const saveCalls = (files: LogFiles, log: readonly CallRecord[]) => save(files, CALLS, log);

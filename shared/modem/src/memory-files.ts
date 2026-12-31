/**
 * The file calls the apps use, in memory: for the demo builds, so trying an
 * app on a FakeModem leaves the real logs alone.
 */
import { Err, Ok } from "@cprussin/option-result";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { type DirEntry, FileType, Listened, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

export type MemoryFiles = Pick<Files, "readText" | "write" | "createDir" | "readDir" | "watch">;

/** Files at the paths `seed` names, with their text. */
export const memoryFiles = (seed: Readonly<Record<string, string>> = {}): MemoryFiles => {
  const held = new Map(Object.entries(seed));
  const watching = new Set<ReadableStreamDefaultController<Listened<string>>>();
  const missing = (path: string): SystemError => ({ kind: SystemErrorKind.NotFound, message: path });
  return {
    readText: async (path) => {
      const text = held.get(path);
      return text === undefined ? Err(missing(path)) : Ok(text);
    },
    write: async (path, data) => {
      held.set(path, typeof data === "string" ? data : new TextDecoder().decode(data));
      watching.forEach((each) => each.enqueue(Listened.Heard(`/home/${path}`)));
      return Ok("written");
    },
    // Every write, whatever the path: a watcher looks at the name.
    watch: async () => {
      let stop = (): void => undefined;
      const items = new ReadableStream<Listened<string>>({
        start: (controller) => {
          watching.add(controller);
          stop = () => {
            if (watching.delete(controller)) controller.close();
          };
        },
      });
      return Ok({ items, stop: () => stop(), ended: new Promise(() => undefined) });
    },
    createDir: async () => Ok("created"),
    readDir: async (path) => {
      const prefix = `${path}/`;
      const names = new Map<string, FileType>();
      for (const file of held.keys()) {
        if (file.startsWith(prefix)) {
          const [name = "", ...rest] = file.slice(prefix.length).split("/");
          names.set(name, rest.length > 0 ? FileType.Directory : FileType.File);
        }
      }
      return names.size === 0
        ? Err(missing(path))
        : Ok([...names].map(([name, fileType]): DirEntry => ({ name, fileType })));
    },
  };
};

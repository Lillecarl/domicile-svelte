import type { Domicile } from "@domicile-desktop/sdk/shell";
import { openers } from "@domicile-desktop/system-apps/openers";
import { useTimers } from "@domicile-svelte/svelte";

import type { InstalledSource } from "./apps.svelte";
import { type FileRow, fileRow, openCommand, typedPath } from "./files";
import type { Item, Source } from "./item";

/** The most found files the launcher lists. */
const SHOWN = 20;

/**
 * How often to ask again while the host still builds its index of home.
 * Nothing signals new results, and a home takes seconds to index.
 */
const ASK_AGAIN_MS = 1000;

/**
 * The home files the host's index finds for the query, after a typed path.
 * Enter opens one with its default app, a folder with `openFolder`;
 * Shift+Enter lists the apps that open it. Call it while a component starts:
 * its timers stop as that component unmounts.
 */
export const filesSource = (domicile: Domicile, apps: InstalledSource, openFolder: (path: string) => void): Source => {
  let found = $state.raw<{ query: string; files: readonly string[] }>({ query: "", files: [] });
  // Plain, not state: `search` runs inside the launcher's derived rows.
  let asked: string | undefined;
  const again = useTimers().slot();

  const ask = (query: string) => {
    again.cancel();
    domicile.files
      .search(query)
      .then(({ files, indexing }) => {
        if (query === asked) {
          found = { query, files };
          if (indexing) {
            again.start(ASK_AGAIN_MS, () => ask(query));
          }
        }
      })
      .catch((error: unknown) => {
        // A newer search rejects this one.
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          console.error("[launcher] searching home:", error);
        }
      });
  };

  const openWith = async (row: FileRow): Promise<Item[]> => {
    const read = await openers(domicile, row.path);
    return read.match({
      Ok: ({ apps: entries, command }) =>
        entries.map((entry) => ({
          key: `open-with:${entry.id}`,
          label: entry.name,
          detail: entry.comment,
          icon: apps.icon(entry.icon),
          run: () => domicile.processes.launch(command(entry)),
        })),
      Err: (error) => {
        throw new Error(`could not find what opens ${row.path}: ${error.message}`);
      },
    });
  };

  const item = (row: FileRow, key: string): Item => ({
    key,
    label: row.name,
    detail: row.isFolder ? `folder${row.folder === undefined ? "" : ` in ${row.folder}`}` : row.folder,
    run: () => (row.isFolder ? openFolder(row.path) : domicile.processes.launch(openCommand(row.path))),
    alternatives: { title: `Open ${row.name} with`, items: () => openWith(row) },
  });

  return {
    search: (query) => {
      const typed = typedPath(query);
      if (typed !== undefined) {
        return [item(typed, `path:${typed.path}`)];
      }
      const trimmed = query.trim();
      if (trimmed === "") {
        // The next launcher asks afresh, and finds what changed since.
        asked = undefined;
        again.cancel();
        return [];
      }
      if (trimmed !== asked) {
        asked = trimmed;
        ask(trimmed);
      }
      return found.query === trimmed
        ? found.files.slice(0, SHOWN).map((path) => item(fileRow(path), `file:${path}`))
        : [];
    },
  };
};

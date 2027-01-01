import type { Domicile } from "@domicile-desktop/sdk/shell";
import { type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { readIconTheme } from "@domicile-desktop/sdk/icon-theme";
import { appIcons, type IconLookup } from "@domicile-desktop/system-apps/app-icons";
import { dataDirs } from "@domicile-desktop/system-apps/data-dirs";
import type { DesktopEntry } from "@domicile-desktop/system-apps/desktop-entry";
import { findApps } from "@domicile-desktop/system-apps/find-apps";
import { installedApps } from "@domicile-desktop/system-apps/installed";
import { omitting } from "@domicile-desktop/system-apps/omit";

import { failed, rerun } from "@domicile-svelte/svelte";

import { appAtOrigin, type Item, type Source } from "./item";

export type InstalledSource = Source & {
  /** Reads again; calls while a read runs fold into one more read. */
  reload: () => void;
  /** The listed apps' desktop entries, by name. */
  readonly listed: readonly DesktopEntry[];
  /** A theme icon's URL by name, once looked up; asks for it on first use. */
  icon: (name: string | undefined) => string | undefined;
  /** The icon of the app whose desktop file ID is `id`, such as a window's. */
  appIcon: (id: string) => string | undefined;
  /**
   * Runs app `id` with `#fragment` on its last argument, as `domicile open
   * --app <module>#<fragment>` takes it; false when no such app is installed.
   */
  runAt: (id: string, fragment: string) => boolean;
  /** Runs app `id`, left out of the list or not; false when no such app is installed. */
  launch: (id: string) => boolean;
  /** The `domicile://` origin app `id` runs at, which its permissions are granted to; none for another app. */
  originOf: (id: string) => string | undefined;
  /** The app whose origin `url` is at, by its desktop file ID without `.desktop`; none for another page. */
  appAt: (url: string) => string | undefined;
  /** That app's name. */
  nameAt: (url: string) => string | undefined;
  /**
   * The icon of the app named `name`, for a window that names its app only
   * by title: an app module's window has no desktop file ID.
   */
  iconNamed: (name: string) => string | undefined;
  /**
   * Desktop file IDs left out, as globs: `!` takes one back and the last
   * match wins, as manganese's `applications.omit`. A list with a bad glob is
   * logged, and the list before it stays.
   */
  omit: readonly string[];
};

const bareId = (id: string) => id.replace(/\.desktop$/u, "");

/**
 * The installed applications, from their desktop entries, with their icons
 * in the desktop's icon theme. `reload` reads them again, so a launcher
 * opened after an install shows it; the old list serves until the read ends.
 * system-apps 1.2.0 leaves out `Terminal` entries.
 */
export const installedSource = (domicile: Domicile): InstalledSource => {
  let entries = $state.raw<DesktopEntry[]>([]);
  // By desktop file ID with no `.desktop`, as `entryOf` matches either.
  let origins = $state.raw<ReadonlyMap<string, string>>(new Map());
  let omitPatterns = $state.raw<readonly string[]>([]);
  let omits = $state.raw<(id: string) => boolean>(() => false);
  const listed = $derived(entries.filter((entry) => !omits(entry.id)));
  // A lookup reads each theme once and each name once: kept while the
  // directories and the theme stay.
  let lookup = $state.raw<{ find: IconLookup; at: string }>();
  // `null` for a name the theme has no usable icon for.
  let icons = $state<Record<string, string | null>>({});
  let asked = new Set<string>();

  // Whether the lock refused the last read, as it does to a shell that starts
  // on a locked desk: with no entries a call that rings in opens no Phone app.
  let refused = false;
  const isLocked = ({ kind }: SystemError) => kind === SystemErrorKind.Locked;

  const read = async () => {
    const [dirs, theme] = await Promise.all([dataDirs(domicile), readIconTheme(domicile)]);
    const themeName = theme.match({
      Ok: (found) => found.match({ Some: (name) => name, None: () => undefined }),
      Err: failed("[launcher] reading the icon theme:"),
    });
    dirs.match({
      Ok: (found) => {
        const at = JSON.stringify([found, themeName]);
        if (lookup?.at !== at) {
          asked = new Set();
          icons = {};
          lookup = { find: appIcons(domicile, found, ["apps"], { theme: themeName }), at };
        }
      },
      Err: () => undefined,
    });
    const [read, installed] = await Promise.all([
      dirs.andThenAsync((found) => installedApps(domicile, found)),
      domicile.apps.installed(),
    ]);
    const fine = () => false;
    refused = read.match({ Ok: fine, Err: isLocked }) || installed.match({ Ok: fine, Err: isLocked });
    read.match({
      Ok: (found) => {
        entries = found.sort((a, b) => a.name.localeCompare(b.name));
      },
      Err: failed("[launcher] reading desktop entries:"),
    });
    installed.match({
      Ok: (apps) => {
        origins = new Map(
          apps.flatMap(({ id, origin }) => (origin === undefined ? [] : [[bareId(id), origin] as const])),
        );
      },
      Err: failed("[launcher] reading app origins:"),
    });
  };

  const icon = (name: string | undefined) => {
    if (name === undefined || lookup === undefined) {
      return undefined;
    }
    if (!asked.has(name)) {
      asked.add(name);
      const { find } = lookup;
      find(name)
        .then((found) =>
          found.match({
            Ok: (url) => {
              if (lookup?.find === find) {
                icons[name] = url.match({ Some: (data) => data, None: () => null });
              }
            },
            Err: failed("[launcher] icon", name),
          }),
        )
        .catch(failed("[launcher] icon", name));
    }
    return icons[name] ?? undefined;
  };

  const originOf = (id: string) => origins.get(bareId(id));
  const appAt = (url: string) => appAtOrigin(origins, url);
  const entryOf = (id: string) => entries.find((entry) => entry.id === id || entry.id === `${id}.desktop`);
  const nameAt = (url: string) => {
    const id = appAt(url);
    return id === undefined ? undefined : entryOf(id)?.name;
  };
  const appIcon = (id: string) => icon(entryOf(id)?.icon);
  // Two apps may share a name, such as Waydroid's Messages beside the
  // phone's own: an app module's window prefers the entry that opens one.
  const iconNamed = (name: string) => {
    const named = entries.filter((entry) => entry.name === name);
    return icon((named.find((entry) => entry.command.includes("--app")) ?? named[0])?.icon);
  };
  const runAt = (id: string, fragment: string) => {
    const command = entryOf(id)?.command;
    if (command === undefined || command.length === 0) {
      return false;
    }
    void domicile.processes.launch([...command.slice(0, -1), `${command.at(-1)}#${fragment}`]);
    return true;
  };

  const launch = (id: string) => {
    const command = entryOf(id)?.command;
    if (command === undefined || command.length === 0) {
      return false;
    }
    void domicile.processes.launch(command);
    return true;
  };

  const item = (entry: DesktopEntry): Item => ({
    key: `app:${entry.id}`,
    label: entry.name,
    detail: entry.comment,
    icon: icon(entry.icon),
    run: () => domicile.processes.launch(entry.command),
  });

  const reload = rerun(read, failed("[launcher] apps:"));
  $effect(() =>
    domicile.session.on("lockchange", () => {
      if (refused && domicile.session.locked === false) reload();
    }),
  );

  return {
    reload,
    icon,
    appIcon,
    runAt,
    launch,
    originOf,
    appAt,
    nameAt,
    iconNamed,
    get listed() {
      return listed;
    },
    get omit() {
      return omitPatterns;
    },
    set omit(patterns) {
      try {
        omits = omitting(patterns);
        omitPatterns = patterns;
      } catch (error) {
        console.error("[launcher] omit:", error);
      }
    },
    search: (query) => (query.trim() === "" ? listed : findApps(listed, query, 50)).map(item),
  };
};

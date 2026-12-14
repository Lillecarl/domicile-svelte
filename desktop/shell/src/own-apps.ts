/**
 * The apps the desktop has without a desktop entry: the windows the shell
 * draws itself, and the ways to open a browser window. The launcher lists
 * them beside the installed apps; keys, commands and window icons read the
 * same table, so a name or an icon is said once.
 */

import type { BrowserProfile } from "@domicile-desktop/sdk/desktop/browser";
import type { LauncherApp } from "@domicile-svelte/launcher/item";
import type { WindowManager } from "@domicile-svelte/windows/manager";

/** A window the shell draws: `kind` is what Scrolling's drawOwn draws by. */
export type OwnApp = {
  readonly kind: string;
  readonly name: string;
  readonly comment: string;
  /** A name in the icon theme. */
  readonly icon: string;
  readonly keywords: readonly string[];
};

export const OWN_APPS: readonly OwnApp[] = [
  {
    kind: "files",
    name: "Files",
    comment: "Browse and open the files in your home",
    icon: "system-file-manager",
    keywords: ["folder", "file manager", "explorer"],
  },
  {
    kind: "patchbay",
    name: "Patchbay",
    comment: "Connect audio and MIDI between programs",
    icon: "audio-card",
    keywords: ["pipewire", "audio", "midi", "routing"],
  },
];

export const ownApp = (kind: string): OwnApp | undefined => OWN_APPS.find((app) => app.kind === kind);

/** Open own app `kind` at `start`, titled by its name. */
export const openOwnApp = (layout: Pick<WindowManager, "openOwn">, kind: string, start = "") =>
  layout.openOwn(kind, start, ownApp(kind)?.name ?? kind);

/** What opening a browser window does, in each kind of storage. */
export type BrowserOpener = {
  /** A window in browser profile `profile`, private or not. */
  inProfile: (profile: string) => void;
  /** A window with storage of its own, in memory: its new windows share it, and nothing else does. */
  temporary: () => void;
};

/** A temporary window's storage: a fresh name each time, never "persist:", so the engine keeps it in memory only. */
export const temporaryPartition = (id: string): string => `temporary-${id}`;

/**
 * A launcher row for a new window in each browser profile, and one for a
 * temporary window. One profile alone needs no name on its row.
 */
export const browserApps = (
  profiles: readonly BrowserProfile[] | undefined,
  open: BrowserOpener,
  icon: string | undefined,
): LauncherApp[] => {
  const all = profiles ?? [];
  const plain = all.filter((profile) => !profile.isPrivate);
  const hidden = all.filter((profile) => profile.isPrivate);
  const row = (profile: BrowserProfile, kind: string, many: boolean): LauncherApp => ({
    key: `browser-profile:${profile.id}`,
    name: many ? `${kind} — ${profile.name}` : kind,
    comment: profile.isPrivate ? "Keeps nothing past its last page" : `Browser profile ${profile.name}`,
    icon,
    keywords: ["browser", "web", "new window", profile.id, profile.name],
    run: () => open.inProfile(profile.id),
  });
  return [
    ...plain.map((profile) => row(profile, "Browser window", plain.length > 1)),
    ...hidden.map((profile) => row(profile, "Private browser window", hidden.length > 1)),
    {
      key: "browser-temporary",
      name: "Temporary browser window",
      comment: "Storage of its own until the browser restarts, shared with no other window",
      icon,
      keywords: ["browser", "web", "new window", "container", "isolated"],
      run: open.temporary,
    },
  ];
};

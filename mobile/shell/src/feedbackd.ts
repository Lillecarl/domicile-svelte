/**
 * The shell's feedbackd theme on disk. feedbackd reads its theme only at start,
 * on SIGHUP and when GSettings names another theme, and never watches the
 * file; the shell has no signal call, so it asks the user's systemd, whose
 * unit runs the D-Bus-activated feedbackd, to send the SIGHUP.
 */
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import type { Files } from "@domicile-desktop/sdk/desktop/files";
import { Bus, type SystemError } from "@domicile-desktop/sdk/system";

import { domicileTheme, readTheme, type Strengths, THEME_PATH, themeText } from "./feedback-theme";

type Bridge = Pick<Dbus, "call">;
const SIGHUP = 1;

const call = (
  dbus: Bridge,
  destination: string,
  path: string,
  iface: string,
  member: string,
  signature: string,
  body: unknown[],
) => dbus.call({ bus: Bus.Session, destination, path, interface: iface, member, signature, body });

/** Sends feedbackd SIGHUP; undefined also when it is not running, as it then reads the theme when it starts. */
export const reloadFeedbackd = async (dbus: Bridge): Promise<SystemError | undefined> => {
  const pid = (
    await call(
      dbus,
      "org.freedesktop.DBus",
      "/org/freedesktop/DBus",
      "org.freedesktop.DBus",
      "GetConnectionUnixProcessID",
      "s",
      ["org.sigxcpu.Feedback"],
    )
  ).match({ Ok: ({ body: [id] }) => (typeof id === "number" ? id : undefined), Err: () => undefined });
  if (pid === undefined) {
    return undefined;
  }
  const unit = await call(
    dbus,
    "org.freedesktop.systemd1",
    "/org/freedesktop/systemd1",
    "org.freedesktop.systemd1.Manager",
    "GetUnitByPID",
    "u",
    [pid],
  );
  return unit.match({
    Ok: async ({ body: [path] }) =>
      typeof path === "string"
        ? (
            await call(dbus, "org.freedesktop.systemd1", path, "org.freedesktop.systemd1.Unit", "Kill", "si", [
              "main",
              SIGHUP,
            ])
          ).match({ Ok: () => undefined, Err: (error) => error })
        : undefined,
    Err: async (error) => error,
  });
};

const createDirs = async (files: Pick<Files, "createDir">, path: string) => {
  const parts = path.split("/").slice(0, -1);
  for (const [index] of parts.entries()) {
    // Those there already fail, and a real failure fails the write after.
    await files.createDir(parts.slice(0, index + 1).join("/"));
  }
};

/**
 * Writes the theme that gives each kind of event its strength over the theme
 * at `parentPath`, and has feedbackd reload it. Nothing when the file already
 * says so. The error says what failed.
 */
export const applyStrengths = async (
  { files, dbus }: { readonly files: Pick<Files, "readText" | "write" | "createDir">; readonly dbus: Bridge },
  parentPath: string,
  strengths: Strengths,
): Promise<SystemError | string | undefined> => {
  const parentText = (await files.readText(parentPath)).match({ Ok: (text) => text, Err: () => undefined });
  const parent = parentText === undefined ? undefined : readTheme(parentText);
  if (parent === undefined) {
    return `no feedbackd theme at ${parentPath}`;
  }
  const text = themeText(domicileTheme(parent, strengths));
  const current = (await files.readText(THEME_PATH)).match({ Ok: (old) => old, Err: () => undefined });
  if (current === text) {
    return undefined;
  }
  await createDirs(files, THEME_PATH);
  const written = (await files.write(THEME_PATH, text)).match({ Ok: () => undefined, Err: (error) => error });
  return written ?? reloadFeedbackd(dbus);
};

/**
 * UDisks2 over the system bus: the removable drives, kept current, and what
 * can be asked of them. Polkit lets the active session's user mount, unlock,
 * eject and power off a removable drive with no password, as udiskie relies
 * on; the shell has no polkit agent, so anything that would need one is not
 * offered (drives.ts).
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, ListenedKind, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

import { type Drive, drivesOf, objectsOf, type Volume } from "./drives";

const SERVICE = "org.freedesktop.UDisks2";

export type DrivesDesktop = { readonly dbus: Pick<Dbus, "call" | "match"> };

const read = async (domicile: DrivesDesktop): Promise<Result<Drive[], SystemError>> =>
  (
    await domicile.dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path: "/org/freedesktop/UDisks2",
      interface: "org.freedesktop.DBus.ObjectManager",
      member: "GetManagedObjects",
    })
  ).andThen(({ body }) => {
    const objects = objectsOf(body);
    return objects === undefined
      ? Err({ kind: SystemErrorKind.Other, message: "UDisks2 answered GetManagedObjects with something else" })
      : Ok(drivesOf(objects));
  });

/**
 * Calls `onDrives` with the drives now and after each change UDisks2
 * signals, and returns a function that stops. An `Err` is a D-Bus failure,
 * such as UDisks2 not running.
 */
export const watchDrives = (
  domicile: DrivesDesktop,
  onDrives: (drives: Result<Drive[], SystemError>) => void,
): (() => void) => {
  let stopped = false;
  let stop = () => undefined as void;
  const report = (drives: Result<Drive[], SystemError>) => {
    if (!stopped) {
      onDrives(drives);
    }
  };
  void (async () => {
    const matched = await domicile.dbus.match({ bus: Bus.System, sender: SERVICE });
    await matched.match({
      Err: async (error) => report(Err(error)),
      Ok: async (listening) => {
        stop = listening.stop;
        if (stopped) {
          listening.stop();
          return;
        }
        const reader = listening.items.getReader();
        report(await read(domicile));
        for (let next = await reader.read(); !next.done && !stopped; next = await reader.read()) {
          // Every UDisks2 signal can change a drive: objects come and go, and
          // properties change as volumes mount. They come in bursts.
          if (next.value.kind === ListenedKind.Missed || next.value.kind === ListenedKind.Heard) {
            report(await read(domicile));
          }
        }
      },
    });
  })().catch((error: unknown) => console.error("[drives] watching UDisks2", error));
  return () => {
    stopped = true;
    stop();
  };
};

type Answer = Promise<Result<"done", SystemError>>;

const call = async (
  domicile: DrivesDesktop,
  path: string,
  iface: string,
  member: string,
  signature: string,
  body: readonly unknown[],
): Answer =>
  (
    await domicile.dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path,
      interface: `${SERVICE}.${iface}`,
      member,
      signature,
      body,
    })
  ).map(() => "done" as const);

/** The block whose filesystem mounts: an unlocked volume's cleartext one. */
const mountable = (volume: Volume) => volume.cleartext ?? volume.block;

/** Mount `volume`, answering where UDisks2 mounted it. */
export const mount = async (domicile: DrivesDesktop, volume: Volume): Promise<Result<string, SystemError>> =>
  (
    await domicile.dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path: mountable(volume),
      interface: `${SERVICE}.Filesystem`,
      member: "Mount",
      signature: "a{sv}",
      body: [{}],
    })
  ).map(({ body: [where] }) => (typeof where === "string" ? where : ""));

export const unmount = (domicile: DrivesDesktop, volume: Volume): Answer =>
  call(domicile, mountable(volume), "Filesystem", "Unmount", "a{sv}", [{}]);

export const unlock = (domicile: DrivesDesktop, volume: Volume, passphrase: string): Answer =>
  call(domicile, volume.block, "Encrypted", "Unlock", "sa{sv}", [passphrase, {}]);

export const lock = (domicile: DrivesDesktop, volume: Volume): Answer =>
  call(domicile, volume.block, "Encrypted", "Lock", "a{sv}", [{}]);

/**
 * Make the drive safe to pull out, as udiskie's detach: unmount each volume,
 * lock each unlocked one, then power the drive off, or eject its media when
 * it cannot. Stops at the first refusal.
 */
export const remove = async (domicile: DrivesDesktop, drive: Drive): Answer => {
  for (const volume of drive.volumes) {
    if (volume.mountPoints.length > 0) {
      const unmounted = await unmount(domicile, volume);
      if (unmounted.isErr()) {
        return unmounted;
      }
    }
    if (volume.encrypted && volume.cleartext !== undefined) {
      const locked = await lock(domicile, volume);
      if (locked.isErr()) {
        return locked;
      }
    }
  }
  return drive.canPowerOff
    ? call(domicile, drive.path, "Drive", "PowerOff", "a{sv}", [{}])
    : call(domicile, drive.path, "Drive", "Eject", "a{sv}", [{}]);
};

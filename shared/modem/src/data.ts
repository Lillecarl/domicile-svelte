/**
 * Mobile data: whether the modem carries it, read from ModemManager, and the
 * switch, through NetworkManager. The switch disconnects NetworkManager's
 * modem device rather than turning WWAN off: WWAN off disables the modem,
 * and texts and calls with it. NetworkManager's network-control action is
 * allowed for the active session, so neither call needs a polkit agent; a
 * change of a profile (profile.ts) needs the `networkmanager` group.
 */
import { Err, Ok, type Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type SystemError, SystemErrorKind } from "@domicile-desktop/sdk/system";

import { type Modem, ModemState, valueOf } from "./mm";

export const NM = "org.freedesktop.NetworkManager";
export const NM_ROOT = "/org/freedesktop/NetworkManager";
export const DEVICE = `${NM}.Device`;
/** NM_DEVICE_TYPE_MODEM. */
const MODEM_DEVICE = 8;

export enum MobileData {
  /** No modem, or not on a network: nothing to switch. */
  Unavailable = "unavailable",
  Off = "off",
  Connecting = "connecting",
  On = "on",
  Disconnecting = "disconnecting",
}

/** Mobile data as ModemManager's modem state tells it. */
export const mobileDataOf = (modem: Modem | undefined): MobileData => {
  switch (modem?.state) {
    case ModemState.Connected:
      return MobileData.On;
    case ModemState.Connecting:
      return MobileData.Connecting;
    case ModemState.Disconnecting:
      return MobileData.Disconnecting;
    case ModemState.Registered:
      return MobileData.Off;
    default:
      return MobileData.Unavailable;
  }
};

/** How a connection that began came out: made, or given up. */
export enum DataOutcome {
  Made = "made",
  Refused = "refused",
}

/**
 * What the change from `before` to `now` says of the connection. NetworkManager
 * answers {@link setMobileData} as it begins, so a network that refuses shows
 * only here, as a modem that was connecting and is off again.
 */
export const dataOutcomeOf = (before: MobileData | undefined, now: MobileData): DataOutcome | undefined => {
  if (now === MobileData.On && before !== MobileData.On) {
    return DataOutcome.Made;
  }
  return before === MobileData.Connecting && now === MobileData.Off ? DataOutcome.Refused : undefined;
};

/** The first device of NetworkManager's modem type, among `devices` as path and type. */
export const modemDeviceOf = (devices: readonly (readonly [string, unknown])[]): string | undefined =>
  devices.find(([, type]) => type === MODEM_DEVICE)?.[0];

/** The bus calls the switch makes. */
export type NmBus = Pick<Dbus, "call">;

const failed = (message: string): SystemError => ({ kind: SystemErrorKind.Other, message });

/** Calls `member` of NetworkManager. */
export const nm = (
  bus: NmBus,
  path: string,
  iface: string,
  member: string,
  signature = "",
  body: readonly unknown[] = [],
) => bus.call({ bus: Bus.System, destination: NM, path, interface: iface, member, signature, body });

const typeOf = async (bus: NmBus, path: string) =>
  (await nm(bus, path, "org.freedesktop.DBus.Properties", "Get", "ss", [DEVICE, "DeviceType"])).map(
    ({ body }) => [path, valueOf({ type: body[0] }, "type")] as const,
  );

/** NetworkManager's device for the modem. */
export const modemDevice = async (bus: NmBus): Promise<Result<string, SystemError>> =>
  (await nm(bus, NM_ROOT, NM, "GetDevices")).match({
    Err: async (error) => Err(error),
    Ok: async ({ body }) => {
      const [list] = body;
      const paths = Array.isArray(list) ? list.filter((each): each is string => typeof each === "string") : [];
      const typed = await Promise.all(paths.map((path) => typeOf(bus, path)));
      const found = modemDeviceOf(
        typed.flatMap((one) => one.match({ Ok: (pair): (readonly [string, unknown])[] => [pair], Err: () => [] })),
      );
      return found === undefined ? Err(failed("NetworkManager has no modem device")) : Ok(found);
    },
  });

/**
 * Turns mobile data on or off. On activates the modem device's best
 * connection, as `nmcli device connect` does; off disconnects it, which also
 * keeps NetworkManager from connecting it again by itself.
 */
export const setMobileData = async (bus: NmBus, on: boolean): Promise<Result<"done", SystemError>> =>
  (await modemDevice(bus)).match({
    Err: async (error) => Err(error),
    Ok: async (device) =>
      (on
        ? await nm(bus, NM_ROOT, NM, "ActivateConnection", "ooo", ["/", device, "/"])
        : await nm(bus, device, DEVICE, "Disconnect")
      ).map(() => "done" as const),
  });

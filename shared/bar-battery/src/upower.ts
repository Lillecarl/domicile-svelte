/**
 * UPower over the system bus, for what `@domicile-desktop/system-battery`
 * leaves out: the other devices with a charge, and the time to full.
 */
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";
import { watchService } from "@domicile-svelte/svelte";

import { type Device, deviceOf, sortedDevices, timeToFullOf } from "./devices";

const SERVICE = "org.freedesktop.UPower";
const DEVICE = `${SERVICE}.Device`;
const DISPLAY = "/org/freedesktop/UPower/devices/DisplayDevice";

export type Power = { devices: Device[]; timeToFull: number | undefined };

type UpowerDesktop = { readonly dbus: Pick<Dbus, "call" | "match"> };

const propertiesOf = async (domicile: UpowerDesktop, path: string): Promise<Record<string, unknown> | undefined> =>
  (
    await domicile.dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path,
      interface: "org.freedesktop.DBus.Properties",
      member: "GetAll",
      signature: "s",
      body: [DEVICE],
    })
  ).match({
    Ok: ({ body: [all] }) => (typeof all === "object" && all !== null ? (all as Record<string, unknown>) : undefined),
    Err: () => undefined,
  });

const read = async (domicile: UpowerDesktop): Promise<Power | undefined> => {
  const listed = await domicile.dbus.call({
    bus: Bus.System,
    destination: SERVICE,
    path: "/org/freedesktop/UPower",
    interface: SERVICE,
    member: "EnumerateDevices",
  });
  const paths = listed.match({
    Ok: ({ body: [all] }) => (Array.isArray(all) ? all.filter((path): path is string => typeof path === "string") : []),
    Err: () => undefined,
  });
  if (paths === undefined) {
    return undefined;
  }
  const [display, ...each] = await Promise.all([DISPLAY, ...paths].map((path) => propertiesOf(domicile, path)));
  const devices = each.flatMap((properties, index) => {
    const device = properties === undefined ? undefined : deviceOf(paths[index] ?? "", properties);
    return device === undefined ? [] : [device];
  });
  return { devices: sortedDevices(devices), timeToFull: display === undefined ? undefined : timeToFullOf(display) };
};

/**
 * Calls `onPower` now and after each UPower signal, and returns a function
 * that stops. Nothing is called while UPower does not answer.
 */
export const watchPower = (domicile: UpowerDesktop, onPower: (power: Power) => void): (() => void) =>
  watchService({
    dbus: domicile.dbus,
    sender: SERVICE,
    // Devices come and go with DeviceAdded and DeviceRemoved, and charges
    // move with PropertiesChanged on each device.
    read: () => read(domicile),
    onValue: (power) => power !== undefined && onPower(power),
    onRefused: (error) => console.error("[battery] watching UPower", error),
    tag: "battery",
  });

/**
 * The Bluetooth panel's words and groups, ported from manganese's. Pure
 * functions over what BlueZ reports.
 */
import type { Device } from "@domicile-desktop/system-bluetooth/bluetooth";

/** The bar item's tooltip: whether it is on, and each connected device's battery. */
export const labelOf = (on: boolean, connected: readonly Device[]): string => {
  if (!on) {
    return "Bluetooth off";
  }
  if (connected.length === 0) {
    return "Bluetooth on";
  }
  const each = connected.map(({ name, battery }) => (battery === undefined ? name : `${name} (${battery}%)`));
  return `Bluetooth: ${each.join(", ")}`;
};

/** The devices as the panel lists them: connected, paired, then nearby, each by name. */
export const groupsOf = (devices: readonly Device[]): [string, Device[]][] => {
  const sorted = devices.toSorted((a, b) => a.name.localeCompare(b.name));
  return [
    ["Connected", sorted.filter((device) => device.connected)],
    ["Paired", sorted.filter((device) => device.paired && !device.connected)],
    ["Nearby", sorted.filter((device) => !device.paired)],
  ];
};

/** What a device's row asks BlueZ to do. */
export type Verb = "connect" | "disconnect" | "pair" | "forget";

/** The row's button: disconnect a connected device, connect a paired one, pair a new one. */
export const primaryVerb = (device: Device): Verb => {
  if (device.connected) {
    return "disconnect";
  }
  return device.paired ? "connect" : "pair";
};

export const VERB_LABELS: Readonly<Record<Verb, string>> = {
  connect: "Connect",
  disconnect: "Disconnect",
  pair: "Pair",
  forget: "Forget",
};

/** What a refusal says, by what was asked. */
export const FAILED: Readonly<Record<Verb, string>> = {
  connect: "Couldn't connect",
  disconnect: "Couldn't disconnect",
  pair: "Couldn't pair",
  forget: "Couldn't forget it",
};

/**
 * The row's second line: the battery while connected, else whether it is
 * paired. A nearby device shows its address, which tells apart devices that
 * share a name.
 */
export const detailOf = (device: Device): string => {
  if (device.connected) {
    return device.battery === undefined ? "Connected" : `Battery ${device.battery}%`;
  }
  return device.paired ? "Not connected" : device.address;
};

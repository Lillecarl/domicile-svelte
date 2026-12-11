/** UPower's other devices: what they are and how charged. Pure functions over its replies. */

import {
  mdBattery,
  mdCellphone,
  mdDevices,
  mdGamepadVariant,
  mdHeadphones,
  mdHeadset,
  mdKeyboard,
  mdMonitor,
  mdMouse,
  mdMusic,
  mdPen,
  mdPrinter,
  mdSpeaker,
  mdTablet,
} from "@domicile-svelte/theme/glyphs";

/** A device that reports its own charge, such as a mouse or a headset. */
export type Device = {
  path: string;
  kind: string;
  icon: string;
  name: string;
  percent: number;
  charging: boolean;
};

type Variant = { signature: string; value: unknown };

const valueOf = (item: unknown): unknown =>
  typeof item === "object" && item !== null && "signature" in item && "value" in item ? (item as Variant).value : item;

// UPower's Device.Type numbers (up-types.h). 1 is line power and 2 a battery
// that feeds the machine: the bar item shows those, so neither is listed.
const KINDS: ReadonlyMap<number, { kind: string; icon: string }> = new Map([
  [3, { kind: "UPS", icon: mdBattery }],
  [4, { kind: "Monitor", icon: mdMonitor }],
  [5, { kind: "Mouse", icon: mdMouse }],
  [6, { kind: "Keyboard", icon: mdKeyboard }],
  [7, { kind: "PDA", icon: mdCellphone }],
  [8, { kind: "Phone", icon: mdCellphone }],
  [9, { kind: "Media player", icon: mdMusic }],
  [10, { kind: "Tablet", icon: mdTablet }],
  [11, { kind: "Computer", icon: mdMonitor }],
  [12, { kind: "Game controller", icon: mdGamepadVariant }],
  [13, { kind: "Pen", icon: mdPen }],
  [14, { kind: "Touchpad", icon: mdMouse }],
  [17, { kind: "Headset", icon: mdHeadset }],
  [18, { kind: "Speakers", icon: mdSpeaker }],
  [19, { kind: "Headphones", icon: mdHeadphones }],
  [21, { kind: "Audio device", icon: mdHeadphones }],
  [22, { kind: "Remote control", icon: mdGamepadVariant }],
  [23, { kind: "Printer", icon: mdPrinter }],
]);
const OTHER = { kind: "Device", icon: mdDevices };

// UPower's Device.State: 1 charging, 4 fully charged, 5 pending charge.
const CHARGING = new Set([1, 5]);

/**
 * The device at `path` from its GetAll reply, or undefined when the bar item
 * already shows it, or it reports no charge.
 */
export const deviceOf = (path: string, properties: Readonly<Record<string, unknown>>): Device | undefined => {
  const type = valueOf(properties["Type"]);
  const percent = valueOf(properties["Percentage"]);
  if (typeof type !== "number" || type <= 2 || typeof percent !== "number") {
    return undefined;
  }
  if (valueOf(properties["PowerSupply"]) === true || valueOf(properties["IsPresent"]) === false) {
    return undefined;
  }
  const { kind, icon } = KINDS.get(type) ?? OTHER;
  const model = valueOf(properties["Model"]);
  const state = valueOf(properties["State"]);
  return {
    path,
    kind,
    icon,
    name: typeof model === "string" && model.trim() !== "" ? model.trim() : kind,
    percent: Math.round(percent),
    charging: typeof state === "number" && CHARGING.has(state),
  };
};

/** By name, so the list does not reorder as charges change. */
export const sortedDevices = (devices: readonly Device[]): Device[] =>
  [...devices].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));

/** Seconds to full from the display device's properties, when UPower knows. */
export const timeToFullOf = (properties: Readonly<Record<string, unknown>>): number | undefined => {
  const seconds = valueOf(properties["TimeToFull"]);
  return typeof seconds === "number" && seconds > 0 ? seconds : undefined;
};

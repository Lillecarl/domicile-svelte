import { expect, test } from "bun:test";

import type { Device } from "@domicile-desktop/system-bluetooth/bluetooth";

import { detailOf, groupsOf, labelOf, primaryVerb } from "./bluetooth";

const device = (name: string, more: Partial<Device> = {}): Device => ({
  path: `/org/bluez/hci0/${name}`,
  adapter: "/org/bluez/hci0",
  address: `AA:BB:${name}`,
  name,
  paired: false,
  connected: false,
  battery: undefined,
  ...more,
});

test("the tooltip says whether it is on and lists connected batteries", () => {
  expect(labelOf(false, [])).toBe("Bluetooth off");
  expect(labelOf(true, [])).toBe("Bluetooth on");
  expect(labelOf(true, [device("Buds", { battery: 80 }), device("Mouse")])).toBe("Bluetooth: Buds (80%), Mouse");
});

test("devices group as connected, paired and nearby, by name", () => {
  const groups = groupsOf([
    device("Zed", { paired: true }),
    device("Buds", { paired: true, connected: true }),
    device("Beacon"),
    device("Alpha", { paired: true }),
  ]);
  expect(groups.map(([label, devices]) => [label, devices.map(({ name }) => name)])).toEqual([
    ["Connected", ["Buds"]],
    ["Paired", ["Alpha", "Zed"]],
    ["Nearby", ["Beacon"]],
  ]);
});

test("each row offers the next step and says where the device stands", () => {
  expect(primaryVerb(device("a", { paired: true, connected: true }))).toBe("disconnect");
  expect(primaryVerb(device("a", { paired: true }))).toBe("connect");
  expect(primaryVerb(device("a"))).toBe("pair");
  expect(detailOf(device("a", { paired: true, connected: true, battery: 40 }))).toBe("Battery 40%");
  expect(detailOf(device("a", { paired: true }))).toBe("Not connected");
  expect(detailOf(device("a"))).toBe("AA:BB:a");
});

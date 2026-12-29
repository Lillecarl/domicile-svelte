import { describe, expect, test } from "bun:test";

import { batteryOf, detailsOf, flowOf, plugEvent, rowsOf } from "./plugd";

const v = (signature: string, value: unknown) => ({ signature, value });

// As plugd's power plugin answered on the FP4, charging over PPS (2026-12-28).
const DETAILS = {
  battery_current_ua: v("i", 974121),
  battery_voltage_uv: v("i", 4062852),
  battery_temp_dc: v("i", 307),
  charge_full_uah: v("i", 3916000),
  charge_uah: v("i", 2075480),
  charge_estimated: v("b", true),
  battery_mode: v("s", "charging"),
  charger_online: v("b", true),
  input_current_ua: v("i", 1173980),
  charge_current_ua: v("i", 1950000),
  pd_mode: v("s", "pps"),
  pd_voltage_uv: v("i", 8600000),
  pd_current_ua: v("i", 2000000),
  pps_offered: v("b", true),
  power_bank: v("b", false),
  heat_level: v("i", 0),
};
const all = { PowerBank: v("b", false), Details: v("a{sv}", DETAILS) };

test("the details parse from GetAll", () => {
  const details = detailsOf(all);
  expect(details?.mode).toBe("charging");
  expect(details?.contract).toEqual({ pps: true, voltageUv: 8600000, currentUa: 2000000, ppsOffered: true });
  expect(details?.chargeEstimated).toBe(true);
  expect(detailsOf({ PowerBank: v("b", false) })).toBeUndefined();
});

test("the battery is plugd's estimate, charging while the charger is in", () => {
  // fp4 2026-12-28: plugd said 76.9 % where UPower said 92 % and "discharging".
  const charging = detailsOf({ ...all, Percentage: v("d", 76.9) });
  if (charging === undefined) throw new Error("no details");
  expect(batteryOf(charging)).toEqual({ charge: 0.769, charging: true });
  const dropped = detailsOf({
    Percentage: v("d", 76.9),
    Details: v("a{sv}", { charger_online: v("b", false) }),
  });
  if (dropped === undefined) throw new Error("no details");
  expect(batteryOf(dropped)).toEqual({ charge: 0.769, charging: false });
  // -1: no estimate yet, as in the first minute after boot.
  const unknown = detailsOf({ ...all, Percentage: v("d", -1) });
  if (unknown === undefined) throw new Error("no details");
  expect(batteryOf(unknown)).toBeUndefined();
});

test("the rows say what the battery and the charger do", () => {
  const details = detailsOf(all);
  if (details === undefined) throw new Error("no details");
  expect(Object.fromEntries(rowsOf(details))).toEqual({
    Battery: "Charging",
    Current: "in 0.97 A at 4.06 V",
    Charge: "about 2,075 of 3,916 mAh",
    Temperature: "30.7 °C",
    Charger: "connected, input 1.17 A",
    "USB PD": "PPS 8.60 V 2.00 A",
    "Charge current limit": "1.95 A",
    Heat: "cool",
    "Power bank": "off",
  });
});

test("the charge counted since plugd began shows in mAh and full cycles", () => {
  // 2026-12-28 12:00 UTC.
  const since = Date.UTC(2026, 11, 28, 12) / 1000;
  const counted = detailsOf({
    ...all,
    Details: v("a{sv}", {
      charge_full_uah: v("i", 3916000),
      charged_uah: v("i", 1874000),
      charged_since_s: v("i", since),
    }),
  });
  if (counted === undefined) throw new Error("no details");
  expect(counted.charged).toEqual({ uah: 1874000, sinceS: since });
  expect(Object.fromEntries(rowsOf(counted)).Charged).toBe("1,874 mAh since 28 Dec 2026, 0.48 cycles");
  const noFull = detailsOf({
    Details: v("a{sv}", { charged_uah: v("i", 1874000), charged_since_s: v("i", since) }),
  });
  if (noFull === undefined) throw new Error("no details");
  expect(Object.fromEntries(rowsOf(noFull)).Charged).toBe("1,874 mAh since 28 Dec 2026");
  expect(detailsOf(all)?.charged).toBeUndefined();
});

test("a phone supplying power says so, with the current out", () => {
  const supplying = detailsOf({
    PowerBank: v("b", true),
    Details: v("a{sv}", {
      battery_mode: v("s", "supplying"),
      battery_current_ua: v("i", -474243),
      charger_online: v("b", false),
    }),
  });
  if (supplying === undefined) throw new Error("no details");
  const rows = Object.fromEntries(rowsOf(supplying));
  expect(rows.Battery).toBe("Supplying power over USB-C");
  expect(rows.Current).toBe("out 0.47 A");
  expect(rows.Charger).toBe("not connected");
  expect(rows["Power bank"]).toBe("on");
  expect(rows["USB PD"]).toBeUndefined();
});

test("plugd's mode decides the flow; a held battery counts as fed", () => {
  const at = (mode: string, online: boolean) => {
    const details = detailsOf({
      Percentage: v("d", 82),
      Details: v("a{sv}", { battery_mode: v("s", mode), charger_online: v("b", online) }),
    });
    if (details === undefined) throw new Error("no details");
    return details;
  };
  expect(flowOf(at("resting", true))).toBe("held");
  expect(batteryOf(at("resting", true))).toEqual({ charge: 0.82, charging: true });
  expect(flowOf(at("draining", true))).toBe("draining");
  expect(batteryOf(at("draining", true))).toEqual({ charge: 0.82, charging: false });
  expect(flowOf(at("supplying", false))).toBe("supplying");
  expect(flowOf(at("charging", true))).toBe("charging");
});

test("plugd's port mode is read, and power bank mode without it is the source", () => {
  expect(detailsOf({ ...all, PortMode: v("s", "dual") })?.portMode).toBe("dual");
  expect(detailsOf({ ...all, PortMode: v("s", "both") })?.portMode).toBeUndefined();
  expect(detailsOf({ ...all, PowerBank: v("b", true) })?.portMode).toBe("source");
});

describe("plugEvent", () => {
  const read = (online: boolean, extra: Record<string, unknown> = {}) => {
    const details = detailsOf({
      ...all,
      PortMode: v("s", "sink"),
      Details: v("a{sv}", { ...DETAILS, charger_online: v("b", online) }),
      ...extra,
    });
    if (details === undefined) throw new Error("no details");
    return details;
  };

  test("a cable in is a plug, out an unplug", () => {
    expect(plugEvent(read(false), read(true))).toBe("power-plug");
    expect(plugEvent(read(true), read(false))).toBe("power-unplug");
  });

  test("the first reading and a repeated one are no event", () => {
    // plugd sends ChargerOnline again on each reading, changed or not.
    expect(plugEvent(undefined, read(true))).toBeUndefined();
    expect(plugEvent(read(true), read(true))).toBeUndefined();
  });

  test("a change around plugd's own port write is no event", () => {
    const replugging = { Replugging: v("b", true) };
    expect(plugEvent(read(false), read(true, replugging))).toBeUndefined();
    expect(plugEvent(read(false, replugging), read(true))).toBeUndefined();
  });

  test("a new port mode feels like a plug, even while plugd writes the port", () => {
    expect(plugEvent(read(true), read(true, { PortMode: v("s", "dual"), Replugging: v("b", true) }))).toBe(
      "power-plug",
    );
  });
});

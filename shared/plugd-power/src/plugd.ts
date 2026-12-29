/**
 * plugd's power plugin (dev.lillecarl.plugd.Power1) on the system bus: the
 * charger and USB PD numbers UPower leaves out, and power bank mode. Absent
 * on a machine without plugd; nothing is called then.
 */
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type SystemError } from "@domicile-desktop/sdk/system";
import type { Battery } from "@domicile-desktop/system-battery/battery";
import type { Flow } from "@domicile-svelte/bar-battery/battery";
import { failed, watchService } from "@domicile-svelte/svelte";

export const SERVICE = "dev.lillecarl.plugd.Power";
export const PATH = "/dev/lillecarl/plugd/power";
export const INTERFACE = "dev.lillecarl.plugd.Power1";

export type BatteryMode = "charging" | "discharging" | "resting" | "draining" | "supplying";

export type PortMode = "sink" | "dual" | "source";

const PORT_MODES: readonly PortMode[] = ["sink", "dual", "source"];

/** Charge plugd counted into the battery, and since when (Unix seconds). */
export type Charged = { uah: number; sinceS: number };

export type Contract = { pps: boolean; voltageUv?: number; currentUa?: number; ppsOffered: boolean };

export type PowerDetails = {
  /** plugd's charge estimate in percent; undefined while it has none, as just after boot. */
  percentage?: number;
  batteryCurrentUa?: number;
  batteryVoltageUv?: number;
  batteryTempDc?: number;
  chargeUah?: number;
  chargeFullUah?: number;
  chargeEstimated: boolean;
  charged?: Charged;
  mode?: BatteryMode;
  chargerOnline?: boolean;
  inputCurrentUa?: number;
  chargeCurrentUa?: number;
  contract?: Contract;
  powerBank: boolean;
  /** Undefined from a plugd too old to have port modes, unless it is a power bank. */
  portMode?: PortMode;
  heatLevel?: number;
  /** plugd wrote the port itself a moment ago, so a charger change is not a cable's. */
  replugging: boolean;
};

/** The `v` of an `a{sv}` entry, which the bridge writes as `{ signature, value }`. */
const variant = (dict: unknown, key: string): unknown => {
  if (typeof dict !== "object" || dict === null || !(key in dict)) return undefined;
  const entry: unknown = (dict as Record<string, unknown>)[key];
  return typeof entry === "object" && entry !== null && "value" in entry ? entry.value : undefined;
};

const number = (dict: unknown, key: string): number | undefined => {
  const value = variant(dict, key);
  return typeof value === "number" ? value : undefined;
};

const MODES: readonly BatteryMode[] = ["charging", "discharging", "resting", "draining", "supplying"];

/** The details from a `GetAll` of the interface; undefined without them. */
export const detailsOf = (all: unknown): PowerDetails | undefined => {
  const details = variant(all, "Details");
  if (typeof details !== "object" || details === null) return undefined;
  const mode = variant(details, "battery_mode");
  const pdMode = variant(details, "pd_mode");
  const online = variant(details, "charger_online");
  const percentage = number(all, "Percentage");
  const chargedUah = number(details, "charged_uah");
  const chargedSince = number(details, "charged_since_s");
  return {
    percentage: percentage !== undefined && percentage >= 0 ? percentage : undefined,
    batteryCurrentUa: number(details, "battery_current_ua"),
    batteryVoltageUv: number(details, "battery_voltage_uv"),
    batteryTempDc: number(details, "battery_temp_dc"),
    chargeUah: number(details, "charge_uah"),
    chargeFullUah: number(details, "charge_full_uah"),
    chargeEstimated: variant(details, "charge_estimated") === true,
    charged:
      chargedUah === undefined || chargedSince === undefined ? undefined : { uah: chargedUah, sinceS: chargedSince },
    mode: MODES.find((each) => each === mode),
    chargerOnline: typeof online === "boolean" ? online : undefined,
    inputCurrentUa: number(details, "input_current_ua"),
    chargeCurrentUa: number(details, "charge_current_ua"),
    contract:
      pdMode === "fixed" || pdMode === "pps"
        ? {
            pps: pdMode === "pps",
            voltageUv: number(details, "pd_voltage_uv"),
            currentUa: number(details, "pd_current_ua"),
            ppsOffered: variant(details, "pps_offered") === true,
          }
        : undefined,
    powerBank: variant(all, "PowerBank") === true || variant(details, "power_bank") === true,
    portMode:
      PORT_MODES.find((each) => each === variant(all, "PortMode")) ??
      (variant(all, "PowerBank") === true ? "source" : undefined),
    heatLevel: number(details, "heat_level"),
    replugging: variant(all, "Replugging") === true,
  };
};

/**
 * The feedbackd event a reading after `before` raises: a cable in or out, or
 * a new port mode, which feels like a plug. The first reading raises none.
 * A charger change around plugd's own port write raises none either: a power
 * bank that a replug wakes is no person's plug.
 */
export const plugEvent = (
  before: PowerDetails | undefined,
  after: PowerDetails,
): "power-plug" | "power-unplug" | undefined => {
  if (before === undefined) return undefined;
  if (before.portMode !== undefined && after.portMode !== undefined && before.portMode !== after.portMode) {
    return "power-plug";
  }
  if (before.replugging || after.replugging) return undefined;
  if (before.chargerOnline === undefined || after.chargerOnline === undefined) return undefined;
  if (before.chargerOnline === after.chargerOnline) return undefined;
  return after.chargerOnline ? "power-plug" : "power-unplug";
};

const FLOWS: Record<BatteryMode, Flow> = {
  charging: "charging",
  discharging: "draining",
  resting: "held",
  draining: "draining",
  supplying: "supplying",
};

/** Where the charge goes; without plugd's mode, charging while the charger is in. */
export const flowOf = (details: PowerDetails): Flow =>
  details.mode === undefined ? (details.chargerOnline === true ? "charging" : "draining") : FLOWS[details.mode];

/**
 * The battery as the bar shows it: plugd's estimate. `charging` means fed by
 * the charger, held included, so the low warnings fire only while it drains.
 */
export const batteryOf = (details: PowerDetails): Battery | undefined => {
  if (details.percentage === undefined) return undefined;
  const flow = flowOf(details);
  return { charge: details.percentage / 100, charging: flow === "charging" || flow === "held" };
};

const amps = (ua: number) => `${(ua / 1e6).toFixed(2)} A`;
const volts = (uv: number) => `${(uv / 1e6).toFixed(2)} V`;
const mah = (uah: number) => Math.round(uah / 1000).toLocaleString("en");
const day = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const MODE_WORDS: Record<BatteryMode, string> = {
  charging: "Charging",
  discharging: "Discharging",
  resting: "Resting, the phone runs from the charger",
  draining: "Draining with the charger in",
  supplying: "Supplying power over USB-C",
};

const HEAT_WORDS = ["cool", "warm: charging slower", "hot: charging slowest"];

/** The panel's rows, label then value; a value the hardware does not report has no row. */
export const rowsOf = (details: PowerDetails): [string, string][] => {
  const rows: [string, string][] = [];
  if (details.mode !== undefined) rows.push(["Battery", MODE_WORDS[details.mode]]);
  const { batteryCurrentUa: current, batteryVoltageUv: voltage } = details;
  if (current !== undefined) {
    const flow = current >= 0 ? `in ${amps(current)}` : `out ${amps(-current)}`;
    rows.push(["Current", voltage === undefined ? flow : `${flow} at ${volts(voltage)}`]);
  }
  if (details.chargeUah !== undefined) {
    const full = details.chargeFullUah === undefined ? "" : ` of ${mah(details.chargeFullUah)}`;
    rows.push(["Charge", `${details.chargeEstimated ? "about " : ""}${mah(details.chargeUah)}${full} mAh`]);
  }
  if (details.charged !== undefined) {
    const { uah, sinceS } = details.charged;
    const cycles = details.chargeFullUah ? `, ${(uah / details.chargeFullUah).toFixed(2)} cycles` : "";
    rows.push(["Charged", `${mah(uah)} mAh since ${day(sinceS)}${cycles}`]);
  }
  if (details.batteryTempDc !== undefined) rows.push(["Temperature", `${(details.batteryTempDc / 10).toFixed(1)} °C`]);
  if (details.chargerOnline !== undefined) {
    const input =
      details.inputCurrentUa === undefined || !details.chargerOnline ? "" : `, input ${amps(details.inputCurrentUa)}`;
    rows.push(["Charger", details.chargerOnline ? `connected${input}` : "not connected"]);
  }
  if (details.contract !== undefined) {
    const { pps, voltageUv, currentUa, ppsOffered } = details.contract;
    const parts = [
      pps ? "PPS" : "fixed",
      voltageUv === undefined ? "" : volts(voltageUv),
      currentUa === undefined ? "" : amps(currentUa),
    ];
    const offered = !pps && ppsOffered ? ", PPS offered" : "";
    rows.push(["USB PD", `${parts.filter((part) => part !== "").join(" ")}${offered}`]);
  }
  if (details.chargeCurrentUa !== undefined) rows.push(["Charge current limit", amps(details.chargeCurrentUa)]);
  if (details.heatLevel !== undefined)
    rows.push(["Heat", HEAT_WORDS[details.heatLevel] ?? `level ${details.heatLevel}`]);
  rows.push(["Power bank", details.powerBank ? "on" : "off"]);
  return rows;
};

type PlugdDesktop = { readonly dbus: Pick<Dbus, "call" | "match"> };

const read = async (domicile: PlugdDesktop): Promise<PowerDetails | undefined> =>
  (
    await domicile.dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path: PATH,
      interface: "org.freedesktop.DBus.Properties",
      member: "GetAll",
      signature: "s",
      body: [INTERFACE],
    })
  ).match({ Ok: ({ body: [all] }) => detailsOf(all), Err: () => undefined });

/** Calls `onDetails` now and after each plugd signal, and returns a function that stops. */
export const watchPlugd = (domicile: PlugdDesktop, onDetails: (details: PowerDetails) => void): (() => void) =>
  watchService({
    dbus: domicile.dbus,
    sender: SERVICE,
    read: () => read(domicile),
    onValue: (details) => details !== undefined && onDetails(details),
    onRefused: failed("[battery] watching plugd"),
    tag: "plugd-power",
  });

/** One of plugd's power methods; the error says why plugd refused. */
const callPower = async (
  domicile: PlugdDesktop,
  member: string,
  args?: { signature: string; body: unknown[] },
): Promise<SystemError | undefined> =>
  (
    await domicile.dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path: PATH,
      interface: INTERFACE,
      member,
      ...args,
    })
  ).match({ Ok: () => undefined, Err: (error) => error });

/** Start or stop power bank mode; the error says why plugd refused. */
export const setPowerBank = (domicile: PlugdDesktop, on: boolean): Promise<SystemError | undefined> =>
  callPower(domicile, on ? "StartPowerBank" : "StopPowerBank");

/**
 * Power off with the battery cut from the board, for storage: the phone stays
 * off, its power key included, until a charger is plugged in.
 */
export const shipMode = (domicile: PlugdDesktop): Promise<SystemError | undefined> => callPower(domicile, "ShipMode");

/**
 * The USB-C port's role: receive only, both ways (a USB device may also
 * draw power), or supply as a power bank.
 */
export const setPortMode = (domicile: PlugdDesktop, mode: PortMode): Promise<SystemError | undefined> =>
  callPower(domicile, "SetPortMode", { signature: "s", body: [mode] });

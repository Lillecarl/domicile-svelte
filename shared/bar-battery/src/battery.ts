/** The battery's words and icon. Pure functions over what UPower reports. */
import type { Battery } from "@domicile-desktop/system-battery/battery";
import {
  mdBattery,
  mdBattery10,
  mdBattery20,
  mdBattery30,
  mdBattery40,
  mdBattery50,
  mdBattery60,
  mdBattery70,
  mdBattery80,
  mdBattery90,
  mdBatteryArrowUp,
  mdBatteryCharging10,
  mdBatteryCharging100,
  mdBatteryCharging20,
  mdBatteryCharging30,
  mdBatteryCharging40,
  mdBatteryCharging50,
  mdBatteryCharging60,
  mdBatteryCharging70,
  mdBatteryCharging80,
  mdBatteryCharging90,
  mdBatteryChargingOutline,
  mdBatteryOutline,
  mdPowerPlugOutline,
} from "@domicile-svelte/theme/glyphs";

/** At or under this charge, a draining battery shows as low. */
export const LOW = 0.15;

// Material Design battery glyphs in Nerd Fonts, from empty to full in tenths.
const DRAINING = [
  mdBatteryOutline,
  mdBattery10,
  mdBattery20,
  mdBattery30,
  mdBattery40,
  mdBattery50,
  mdBattery60,
  mdBattery70,
  mdBattery80,
  mdBattery90,
  mdBattery,
];
const CHARGING = [
  mdBatteryChargingOutline,
  mdBatteryCharging10,
  mdBatteryCharging20,
  mdBatteryCharging30,
  mdBatteryCharging40,
  mdBatteryCharging50,
  mdBatteryCharging60,
  mdBatteryCharging70,
  mdBatteryCharging80,
  mdBatteryCharging90,
  mdBatteryCharging100,
];

/**
 * Where the charge goes. `held`: a charger is in but the battery neither
 * charges nor drains, as at a charge limit (UPower's "pending charge").
 * `supplying`: the battery powers another device over USB.
 */
export type Flow = "charging" | "draining" | "held" | "supplying";

/** The flow of a source that only says whether it charges. */
export const flowOf = ({ charging }: Battery): Flow => (charging ? "charging" : "draining");

/** The charge in whole percent. */
export const percentOf = ({ charge }: Battery): number => Math.round(charge * 100);

/** At or under this charge, a draining battery shows as critical. */
export const CRITICAL = 0.05;

export const isLow = (battery: Battery): boolean => !battery.charging && battery.charge <= LOW;

export const isCritical = (battery: Battery): boolean => !battery.charging && battery.charge <= CRITICAL;

/**
 * The warning to send when the battery goes from `before` to `now`: once as
 * a draining battery falls to LOW, and once more at CRITICAL. None for the
 * first reading, so a start at low charge stays quiet.
 */
export const warningOf = (before: Battery | undefined, now: Battery): "low" | "critical" | undefined => {
  if (before === undefined || now.charging) {
    return undefined;
  }
  const crossed = (level: number) => now.charge <= level && (before.charging || before.charge > level);
  if (crossed(CRITICAL)) {
    return "critical";
  }
  return crossed(LOW) ? "low" : undefined;
};

// No glyph shows a battery with a plug, so a held battery is its level and a plug.
export const iconOf = (battery: Battery, flow: Flow = flowOf(battery)): string => {
  const tenth = Math.round(Math.min(Math.max(battery.charge, 0), 1) * 10);
  switch (flow) {
    case "charging":
      return CHARGING[tenth] ?? "";
    case "held":
      return `${DRAINING[tenth] ?? ""}${mdPowerPlugOutline}`;
    case "supplying":
      return mdBatteryArrowUp;
    case "draining":
      return DRAINING[tenth] ?? "";
  }
};

/** How long the charge lasts, to the minute: "2 h 05 min", "45 min". */
export const durationOf = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min` : `${hours} h ${String(rest).padStart(2, "0")} min`;
};

/** The tooltip: the charge, then how long to full or how long it lasts. */
export const labelOf = (battery: Battery, secondsToFull?: number, flow: Flow = flowOf(battery)): string => {
  const percent = `Battery ${percentOf(battery)}%`;
  if (flow === "held") {
    return `${percent}, plugged in, not charging`;
  }
  if (flow === "supplying") {
    return `${percent}, supplying power over USB`;
  }
  if (flow === "charging") {
    return secondsToFull === undefined ? `${percent}, charging` : `${percent}, ${durationOf(secondsToFull)} to full`;
  }
  return battery.secondsLeft === undefined ? percent : `${percent}, ${durationOf(battery.secondsLeft)} left`;
};

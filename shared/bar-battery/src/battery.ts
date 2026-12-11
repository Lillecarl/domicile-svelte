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

export const iconOf = (battery: Battery): string => {
  const tenth = Math.round(Math.min(Math.max(battery.charge, 0), 1) * 10);
  return (battery.charging ? CHARGING : DRAINING)[tenth] ?? "";
};

/** How long the charge lasts, to the minute: "2 h 05 min", "45 min". */
export const durationOf = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min` : `${hours} h ${String(rest).padStart(2, "0")} min`;
};

/** The tooltip: the charge, then how long to full or how long it lasts. */
export const labelOf = (battery: Battery, secondsToFull?: number): string => {
  const percent = `Battery ${percentOf(battery)}%`;
  if (battery.charging) {
    return secondsToFull === undefined ? `${percent}, charging` : `${percent}, ${durationOf(secondsToFull)} to full`;
  }
  return battery.secondsLeft === undefined ? percent : `${percent}, ${durationOf(battery.secondsLeft)} left`;
};

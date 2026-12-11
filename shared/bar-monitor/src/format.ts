import type { Unit } from "./metrics";

/**
 * Three significant digits, as 1.23, 12.3 and 123; a larger number keeps its
 * whole digits. Every unit uses it, so all charts read alike.
 */
const significant = (value: number): string => {
  const size = Math.abs(value);
  return value.toFixed(size === 0 || size >= 100 ? 0 : size >= 10 ? 1 : 2);
};

/** A number and its unit, one space apart; no space for no unit. */
const withUnit = (number: string, unit: string): string => (unit === "" ? number : `${number} ${unit}`);

const scaled = (value: number, step: number, names: readonly string[]): string => {
  let size = Math.abs(value);
  let index = 0;
  while (size >= step && index < names.length - 1) {
    size /= step;
    index += 1;
  }
  // A unit's smallest step counts whole things: 512 B, not 512.00 B.
  const number = index === 0 && Number.isInteger(size) ? String(size) : significant(size);
  return withUnit(`${value < 0 ? "-" : ""}${number}`, names[index] ?? "");
};

const BYTES = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
const THOUSANDS = ["", "k", "M", "G"];

export const format = (value: number, unit: Unit): string => {
  switch (unit) {
    case "percent":
      return withUnit(significant(value), "%");
    case "bytes":
      return scaled(value, 1024, BYTES);
    case "bytes/s":
      return `${scaled(value, 1024, BYTES)}/s`;
    case "hertz":
      return scaled(value, 1000, ["Hz", "kHz", "MHz", "GHz"]);
    case "celsius":
      return withUnit(significant(value), "°C");
    case "rpm":
      return withUnit(significant(value), "rpm");
    case "volts":
      return withUnit(significant(value), "V");
    case "amps":
      return withUnit(significant(value), "A");
    case "watts":
      return withUnit(significant(value), "W");
    case "/s":
      return `${scaled(value, 1000, THOUSANDS)}/s`;
    case "count":
      return scaled(value, 1000, THOUSANDS);
  }
};

/** A count of seconds as days, hours and minutes. */
export const duration = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  const days = Math.floor(minutes / 1440);
  const clock = `${Math.floor((minutes % 1440) / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  return days === 0 ? clock : `${days} d ${clock}`;
};

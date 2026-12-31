/**
 * Automatic rotation: which way up the phone is, from iio-sensor-proxy over
 * the system bus, and how the screen turns to it.
 */

import type { Properties } from "@domicile-desktop/sdk/desktop/dbus-properties";
import type { Watch } from "@domicile-svelte/svelte";

import { type SensorBus, watchClaimed, watchSensors } from "./sensor-proxy";

/** How the screen is turned, as `domicile configure-display <display> transform` takes it. */
export type Turn = "normal" | "90" | "270";

/** Each turn as the SDK's display list names it. */
export const TRANSFORMS = { normal: "normal", "90": "rotate-90", "270": "rotate-270" } as const;

// The sensor names the edge that is up. Upside down turns nothing, as on
// Android; nor does flat on a table, which the sensor reports as no change.
const TURNS: Readonly<Record<string, Turn>> = { normal: "normal", "left-up": "90", "right-up": "270" };

/** How the screen turns for a position the sensor names; undefined to stay as it is. */
export const turnOf = (position: string | undefined): Turn | undefined =>
  position === undefined ? undefined : TURNS[position];

/** What the phone keeps across restarts. */
export type Rotation = {
  /** Whether the screen follows the phone. */
  readonly on: boolean;
  /** How it was turned last; undefined until the sensor turned it once. */
  readonly turn: Turn | undefined;
};

const isTurn = (value: unknown): value is Turn => typeof value === "string" && value in TRANSFORMS;

/** The kept rotation; on, for none kept or one that does not read. */
export const readRotation = (text: string | null): Rotation => {
  let parsed: { on?: unknown; turn?: unknown } | null;
  try {
    parsed = JSON.parse(text ?? "null");
  } catch {
    // Not one the shell wrote: as on a new phone.
    parsed = null;
  }
  return { on: parsed?.on !== false, turn: isTurn(parsed?.turn) ? parsed.turn : undefined };
};

/** The rotation, as {@link readRotation} reads it. */
export const rotationJson = ({ on, turn }: Rotation): string => JSON.stringify({ on, turn });

/** The side of the turned screen that the edge with the camera notch is on; undefined at the top. */
export const notchSide = (transform: string | undefined): "left" | "right" | undefined =>
  transform === TRANSFORMS["90"] ? "right" : transform === TRANSFORMS["270"] ? "left" : undefined;

const positionOf = (properties: Properties): string | undefined => {
  const position = properties["AccelerometerOrientation"]?.value;
  return typeof position === "string" ? position : undefined;
};

/** Whether the phone has an accelerometer. Claims nothing, so the sensor stays off. */
export const watchAccelerometer =
  (dbus: SensorBus): Watch<boolean> =>
  (onValue) =>
    watchSensors(dbus)((properties) => onValue(properties["HasAccelerometer"]?.value === true));

/** The position the phone is in. The accelerometer measures while this is watched. */
export const watchPosition = (dbus: SensorBus): Watch<string | undefined> => {
  const watch = watchClaimed(dbus, "Accelerometer");
  return (onValue) => watch((properties) => onValue(positionOf(properties)));
};

/**
 * Automatic rotation: which way up the phone is, from iio-sensor-proxy over
 * the system bus, and how the screen turns to it.
 * See https://gitlab.freedesktop.org/hadess/iio-sensor-proxy.
 */

import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import {
  allProperties,
  type Properties,
  propertiesSchema,
  watchProperties,
} from "@domicile-desktop/sdk/desktop/dbus-properties";
import { Bus } from "@domicile-desktop/sdk/system";
import { failed, fromListening, type Watch } from "@domicile-svelte/svelte";

/** iio-sensor-proxy's object. */
const PROXY = {
  bus: Bus.System,
  destination: "net.hadess.SensorProxy",
  path: "/net/hadess/SensorProxy",
  interface: "net.hadess.SensorProxy",
} as const;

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

type SensorBus = Pick<Dbus, "call" | "match">;

/** Whether the phone has an accelerometer. Claims nothing, so the sensor stays off. */
export const watchAccelerometer =
  (dbus: SensorBus): Watch<boolean> =>
  (onValue) =>
    fromListening(
      () => watchProperties(dbus, PROXY),
      "the motion sensors",
    )((properties) => onValue(properties["HasAccelerometer"]?.value === true));

const call = (dbus: SensorBus, member: string) => dbus.call({ ...PROXY, member });

const release = (dbus: SensorBus): Promise<void> => {
  const fail = failed("[rotation] releasing the accelerometer");
  return call(dbus, "ReleaseAccelerometer")
    .then((result) => result.match({ Ok: () => undefined, Err: fail }))
    .catch(fail);
};

/**
 * The position the phone is in, while watched. A watch claims the
 * accelerometer, which costs power until it stops, and claims it again after
 * the sensor service or the compositor restarts: both forget it.
 *
 * A watch started while the one before still stops waits for its release,
 * which would end the new claim too: the service counts one claim a client.
 */
export const watchPosition = (dbus: SensorBus): Watch<string | undefined> => {
  let released: Promise<void> = Promise.resolve();
  const claimed = async () =>
    (await call(dbus, "ClaimAccelerometer")).andThenAsync(() => allProperties(dbus, PROXY, propertiesSchema));
  return (onValue) => {
    const before = released;
    let free: () => void = () => undefined;
    released = new Promise((resolve) => (free = resolve));
    return fromListening<Properties, NonNullable<unknown>>(async () => {
      await before;
      const started = await watchProperties(dbus, PROXY, claimed);
      if (started.isErr()) free();
      return started.map((listening) => ({
        ...listening,
        stop: () => {
          listening.stop();
          void release(dbus).then(free);
        },
      }));
    }, "the phone's position")((properties) => onValue(positionOf(properties)));
  };
};

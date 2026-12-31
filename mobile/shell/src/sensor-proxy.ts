/**
 * The phone's sensors, from iio-sensor-proxy over the system bus.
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

/** What the sensors need of the desktop's D-Bus. */
export type SensorBus = Pick<Dbus, "call" | "match">;

/** A sensor as the service's method names have it, `Claim…` and `Release…`. */
export type Sensor = "Accelerometer" | "Proximity";

/** What the service says, with no sensor claimed: none is turned on. */
export const watchSensors = (dbus: SensorBus): Watch<Properties> =>
  fromListening(() => watchProperties(dbus, PROXY), "the motion sensors");

const call = (dbus: SensorBus, member: string) => dbus.call({ ...PROXY, member });

const release = (dbus: SensorBus, sensor: Sensor): Promise<void> => {
  const fail = failed(`[sensors] releasing the ${sensor}`);
  return call(dbus, `Release${sensor}`)
    .then((result) => result.match({ Ok: () => undefined, Err: fail }))
    .catch(fail);
};

/**
 * What the service says, with `sensor` claimed while watched. A claimed
 * sensor costs power until the watch stops, and is claimed again after the
 * sensor service or the compositor restarts: both forget it.
 *
 * A watch started while the one before still stops waits for its release,
 * which would end the new claim too: the service counts one claim a client.
 */
export const watchClaimed = (dbus: SensorBus, sensor: Sensor): Watch<Properties> => {
  let released: Promise<void> = Promise.resolve();
  const claimed = async () =>
    (await call(dbus, `Claim${sensor}`)).andThenAsync(() => allProperties(dbus, PROXY, propertiesSchema));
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
          void release(dbus, sensor).then(free);
        },
      }));
    }, `the ${sensor}`)(onValue);
  };
};

// What a locked desktop may still run for this shell. The compositor runs
// nothing else while locked: see domicile's
// docs/architecture/LOCK-READOUTS-FROM-THE-SHELL.md. The entries are the
// lists domicile's system-battery, system-backlight, system-audio and
// system-bluetooth export as `./lock-screen`; the published libraries this
// repository installs predate that export, so they are written out here.
import type { Session } from "@domicile-desktop/sdk/desktop/session";
import { Bus, type LockReadout, SystemErrorKind } from "@domicile-desktop/sdk/system";
import { failed } from "@domicile-svelte/svelte";

const PROPERTIES = "org.freedesktop.DBus.Properties";
const UPOWER = "org.freedesktop.UPower";
const DISPLAY_DEVICE = "/org/freedesktop/UPower/devices/DisplayDevice";
const SENSOR_PROXY = "net.hadess.SensorProxy";
const SENSORS = "/net/hadess/SensorProxy";
const BLUEZ = "org.bluez";
const C_LOCALE = { LC_ALL: "C" };
/** The highest raw volume the lock screen may set: 150%, as the mixer. */
const LOUDEST = 98_304;

/** The battery's charge, from UPower's combined device. */
const battery: readonly LockReadout[] = [
  {
    call: {
      body: [{ is: "org.freedesktop.UPower.Device" }],
      bus: Bus.System,
      destination: { is: UPOWER },
      interface: PROPERTIES,
      member: "GetAll",
      path: DISPLAY_DEVICE,
      signature: "s",
    },
  },
  {
    match: {
      bus: Bus.System,
      interface: PROPERTIES,
      member: "PropertiesChanged",
      path: DISPLAY_DEVICE,
      sender: UPOWER,
    },
  },
];

/** Backlight changes, the brightness keys, and the light sensor. */
const backlight: readonly LockReadout[] = [
  {
    spawn: {
      argv: [{ is: "udevadm" }, { is: "monitor" }, { is: "--kernel" }, { is: "--subsystem-match=backlight" }],
      env: {},
    },
  },
  {
    call: {
      // logind sets only an existing backlight of the session's seat, so it bounds the free name.
      body: [{ is: "backlight" }, "name", { whole: 4_294_967_295 }],
      bus: Bus.System,
      destination: { is: "org.freedesktop.login1" },
      interface: "org.freedesktop.login1.Session",
      member: "SetBrightness",
      path: "/org/freedesktop/login1/session/auto",
      signature: "ssu",
    },
  },
  {
    call: {
      body: [{ is: SENSOR_PROXY }],
      bus: Bus.System,
      destination: { is: SENSOR_PROXY },
      interface: PROPERTIES,
      member: "GetAll",
      path: SENSORS,
      signature: "s",
    },
  },
  {
    call: {
      bus: Bus.System,
      destination: { is: SENSOR_PROXY },
      interface: SENSOR_PROXY,
      member: "ClaimLight",
      path: SENSORS,
    },
  },
  {
    match: { bus: Bus.System, interface: PROPERTIES, member: "PropertiesChanged", path: SENSORS, sender: SENSOR_PROXY },
  },
];

/** The sound server's state, and an output's volume and mute. Inputs stay out: an unmuted microphone records. */
const audio: readonly LockReadout[] = [
  {
    spawn: {
      argv: [{ is: "pactl" }, { is: "-f" }, { is: "json" }, { oneOf: ["info", "list", "subscribe"] }],
      env: C_LOCALE,
    },
  },
  {
    spawn: {
      argv: [{ is: "pactl" }, { is: "--" }, { is: "set-sink-volume" }, "name", { whole: LOUDEST }],
      env: C_LOCALE,
    },
  },
  {
    spawn: {
      argv: [{ is: "pactl" }, { is: "--" }, { is: "set-sink-mute" }, "name", { oneOf: ["0", "1"] }],
      env: C_LOCALE,
    },
  },
];

/** Bluetooth adapters and devices, read only. */
const bluetooth: readonly LockReadout[] = [
  {
    call: {
      bus: Bus.System,
      destination: { is: BLUEZ },
      interface: "org.freedesktop.DBus.ObjectManager",
      member: "GetManagedObjects",
      path: "/",
    },
  },
  { match: { bus: Bus.System, sender: BLUEZ } },
];

export const LOCK_READOUTS: readonly LockReadout[] = [...battery, ...backlight, ...audio, ...bluetooth];

const fail = failed("[lock] could not set the lock screen readouts");

/**
 * Send `LOCK_READOUTS` to the compositor. A page reloaded while locked is
 * refused and the list it sent before stays, so that refusal is no failure.
 *
 * The engine builds the session object, not this bundle's SDK: an engine
 * older than the call lacks it and runs its own built-in list instead.
 */
export const sendLockReadouts = (session: Partial<Pick<Session, "setLockReadouts">>): void => {
  if (typeof session.setLockReadouts !== "function") return;
  session
    .setLockReadouts(LOCK_READOUTS)
    .then((set) => {
      set.match({
        Err: (error) => {
          if (error.kind !== SystemErrorKind.Locked) fail(error);
        },
        Ok: () => undefined,
      });
    })
    .catch(fail);
};

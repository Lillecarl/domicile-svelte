// What a locked desktop may still run for this shell. The compositor runs
// nothing else while locked: see domicile's
// docs/architecture/LOCK-READOUTS-FROM-THE-SHELL.md. The entries are the
// lists domicile's system-battery, system-backlight, system-audio and
// system-bluetooth export as `./lock-screen`; the published libraries this
// repository installs predate that export, so they are written out here.
import type { Session } from "@domicile-desktop/sdk/desktop/session";
import { Bus, LockReadout, ReadoutWord, SystemErrorKind } from "@domicile-desktop/sdk/system";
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
  LockReadout.Call({
    body: [ReadoutWord.Is("org.freedesktop.UPower.Device")],
    bus: Bus.System,
    destination: ReadoutWord.Is(UPOWER),
    interface: PROPERTIES,
    member: "GetAll",
    path: DISPLAY_DEVICE,
    signature: "s",
  }),
  LockReadout.Match({
    bus: Bus.System,
    interface: PROPERTIES,
    member: "PropertiesChanged",
    path: DISPLAY_DEVICE,
    sender: UPOWER,
  }),
];

/** Setting the backlight, and the light sensor. */
const backlight: readonly LockReadout[] = [
  LockReadout.Call({
    // logind sets only an existing backlight of the session's seat, so it bounds the free name.
    body: [ReadoutWord.Is("backlight"), ReadoutWord.Name(), ReadoutWord.Whole(4_294_967_295)],
    bus: Bus.System,
    destination: ReadoutWord.Is("org.freedesktop.login1"),
    interface: "org.freedesktop.login1.Session",
    member: "SetBrightness",
    path: "/org/freedesktop/login1/session/auto",
    signature: "ssu",
  }),
  LockReadout.Call({
    body: [ReadoutWord.Is(SENSOR_PROXY)],
    bus: Bus.System,
    destination: ReadoutWord.Is(SENSOR_PROXY),
    interface: PROPERTIES,
    member: "GetAll",
    path: SENSORS,
    signature: "s",
  }),
  LockReadout.Call({
    bus: Bus.System,
    destination: ReadoutWord.Is(SENSOR_PROXY),
    interface: SENSOR_PROXY,
    member: "ClaimLight",
    path: SENSORS,
  }),
  LockReadout.Match({
    bus: Bus.System,
    interface: PROPERTIES,
    member: "PropertiesChanged",
    path: SENSORS,
    sender: SENSOR_PROXY,
  }),
];

/** The sound server's state, and an output's volume and mute. Inputs stay out: an unmuted microphone records. */
const audio: readonly LockReadout[] = [
  LockReadout.Spawn({
    argv: [
      ReadoutWord.Is("pactl"),
      ReadoutWord.Is("-f"),
      ReadoutWord.Is("json"),
      ReadoutWord.OneOf(["info", "list", "subscribe"]),
    ],
    env: C_LOCALE,
  }),
  LockReadout.Spawn({
    argv: [
      ReadoutWord.Is("pactl"),
      ReadoutWord.Is("--"),
      ReadoutWord.Is("set-sink-volume"),
      ReadoutWord.Name(),
      ReadoutWord.Whole(LOUDEST),
    ],
    env: C_LOCALE,
  }),
  LockReadout.Spawn({
    argv: [
      ReadoutWord.Is("pactl"),
      ReadoutWord.Is("--"),
      ReadoutWord.Is("set-sink-mute"),
      ReadoutWord.Name(),
      ReadoutWord.OneOf(["0", "1"]),
    ],
    env: C_LOCALE,
  }),
];

/** Bluetooth adapters and devices, read only. */
const bluetooth: readonly LockReadout[] = [
  LockReadout.Call({
    bus: Bus.System,
    destination: ReadoutWord.Is(BLUEZ),
    interface: "org.freedesktop.DBus.ObjectManager",
    member: "GetManagedObjects",
    path: "/",
  }),
  LockReadout.Match({ bus: Bus.System, sender: BLUEZ }),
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

/**
 * plugd's haptics plugin (dev.lillecarl.plugd.Haptics1) on the system bus:
 * one strength for every vibration, feedbackd's included. Absent on a
 * machine without it; the Settings app then leaves the slider out.
 */
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type SystemError } from "@domicile-desktop/sdk/system";
import { failed, watchService } from "@domicile-svelte/svelte";

export const SERVICE = "dev.lillecarl.plugd.Haptics";
export const PATH = "/dev/lillecarl/plugd/haptics";
export const INTERFACE = "dev.lillecarl.plugd.Haptics1";

type HapticsDesktop = { readonly dbus: Pick<Dbus, "call" | "match"> };

/** The percentage from a `Get` of `Strength`, which the bridge writes as `{ signature, value }`. */
export const strengthOf = (reply: unknown): number | undefined => {
  const value: unknown = typeof reply === "object" && reply !== null && "value" in reply ? reply.value : undefined;
  return typeof value === "number" && value >= 0 && value <= 100 ? value : undefined;
};

const read = async ({ dbus }: HapticsDesktop): Promise<number | undefined> =>
  (
    await dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path: PATH,
      interface: "org.freedesktop.DBus.Properties",
      member: "Get",
      signature: "ss",
      body: [INTERFACE, "Strength"],
    })
  ).match({ Ok: ({ body: [reply] }) => strengthOf(reply), Err: () => undefined });

/** Calls `onStrength` now and after each change, and returns a function that stops. */
export const watchStrength = (domicile: HapticsDesktop, onStrength: (percent: number) => void): (() => void) =>
  watchService({
    dbus: domicile.dbus,
    sender: SERVICE,
    read: () => read(domicile),
    onValue: (percent) => percent !== undefined && onStrength(percent),
    onRefused: failed("[haptics] watching plugd"),
    tag: "haptics",
  });

/** Sets every vibration's strength; the error says why plugd refused. */
export const setStrength = async ({ dbus }: HapticsDesktop, percent: number): Promise<SystemError | undefined> =>
  (
    await dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path: PATH,
      interface: INTERFACE,
      member: "SetStrength",
      signature: "u",
      body: [percent],
    })
  ).match({ Ok: () => undefined, Err: (error) => error });

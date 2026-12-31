/** Joining a Wi-Fi network until it is known whether it worked. */
import { Err, Ok, type Result } from "@cprussin/option-result";
import { Bus, type DbusSignal, type Listened, ListenedKind, type SystemError } from "@domicile-desktop/sdk/system";
import {
  connectWifi,
  forgetWifi,
  type Wifi,
  WifiBackend,
  type WifiDesktop,
  type WifiNetwork,
} from "@domicile-desktop/system-network/wifi";

export enum JoinErrorKind {
  /** The network took no such password. */
  Password,
  Other,
}

export type JoinError = { readonly kind: JoinErrorKind; readonly message: string };

const DEVICE = "org.freedesktop.NetworkManager.Device";

// NMDeviceState: the steps of a join run from Prepare to Secondaries.
const DISCONNECTED = 30;
const PREPARE = 40;
const SECONDARIES = 90;
const ACTIVATED = 100;
const FAILED = 120;
/** NMDeviceStateReason: a wrong password, as nobody here answers NetworkManager's request for another. */
const NO_SECRETS = 7;

const other = (message: string): JoinError => ({ kind: JoinErrorKind.Other, message });

/** What the device's states say of a join: undefined while it goes on. */
const verdict = () => {
  let started = false;
  return (state: unknown, reason: unknown): Result<"joined", JoinError> | undefined => {
    if (state === ACTIVATED) {
      return Ok("joined");
    }
    if (state === FAILED) {
      return Err(
        reason === NO_SECRETS
          ? { kind: JoinErrorKind.Password, message: "NetworkManager has no password that works" }
          : other(`NetworkManager gave up, for its reason ${reason}`),
      );
    }
    if (typeof state === "number") {
      if (started && state <= DISCONNECTED) {
        return Err(other("the join was broken off"));
      }
      // The network before this one can still be on its way down.
      started ||= state >= PREPARE && state <= SECONDARIES;
    }
    return undefined;
  };
};

const settled = async (items: ReadableStream<Listened<DbusSignal>>): Promise<Result<"joined", JoinError>> => {
  const judge = verdict();
  const reader = items.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return Err(other("NetworkManager went away"));
    }
    if (value.kind === ListenedKind.Heard) {
      const [state, , reason] = value.item.body;
      const said = judge(state, reason);
      if (said !== undefined) {
        return said;
      }
    }
  }
};

/**
 * Joins `network`, with `passphrase` for one that asks. A passphrase for a
 * saved network replaces the saved one.
 *
 * NetworkManager answers the call before it tries the password, so its answer
 * is the state that the device comes to. iwd answers when it has joined.
 */
export const joinWifi = async (
  desktop: WifiDesktop,
  wifi: Wifi,
  network: WifiNetwork,
  passphrase: string | undefined,
): Promise<Result<"joined", JoinError>> => {
  const refused = ({ message }: SystemError) => other(message);
  const ask = async (): Promise<Result<NonNullable<unknown>, JoinError>> => {
    const saved = wifi.saved.find(({ profile }) => profile === network.profile);
    if (passphrase === undefined || saved === undefined) {
      return (await connectWifi(desktop, wifi, network, passphrase)).mapErr(refused);
    }
    return (await forgetWifi(desktop, wifi, saved))
      .mapErr(refused)
      .andThenAsync(async () =>
        (await connectWifi(desktop, wifi, { ...network, profile: undefined }, passphrase)).mapErr(refused),
      );
  };
  if (wifi.backend !== WifiBackend.NetworkManager) {
    return (await ask()).map(() => "joined" as const);
  }
  const listening = await desktop.dbus.match({
    bus: Bus.System,
    sender: "org.freedesktop.NetworkManager",
    path: wifi.device,
    interface: DEVICE,
    member: "StateChanged",
  });
  return listening.mapErr(refused).andThenAsync(async ({ items, stop }) => {
    try {
      return await (await ask()).andThenAsync(() => settled(items));
    } finally {
      stop();
    }
  });
};

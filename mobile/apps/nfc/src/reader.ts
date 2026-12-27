/**
 * The reader: plugd's NFC plugin (dev.lillecarl.plugd.Nfc1) on the system
 * bus. The holder is the caller's bus connection, and an app's calls go
 * out on the desktop's connection: an app that opens the reader must
 * release it, or the reader stays taken while the desktop runs.
 */
import { Err, None, Ok, type Option, type Result, Some } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type SystemError } from "@domicile-desktop/sdk/system";

export const SERVICE = "dev.lillecarl.plugd.Nfc";
export const PATH = "/dev/lillecarl/plugd/nfc";
export const INTERFACE = "dev.lillecarl.plugd.Nfc1";
const NO_TAG = `${INTERFACE}.Error.NoTag`;

/** NCI's RF protocol and technology codes (NCI 2.0, tables 133 and 130). */
export enum Protocol {
  T1T = 1,
  T2T = 2,
  T3T = 3,
  IsoDep = 4,
  NfcDep = 5,
  T5T = 6,
}

export enum Technology {
  A = 0,
  B = 1,
  F = 2,
  V = 6,
}

export type Tag = { uid: Uint8Array; protocol: Protocol; technology: Technology };

export type Reader = {
  acquire(): Promise<Result<true, string>>;
  /** The next card within `seconds`; None when none came. */
  poll(seconds: number): Promise<Result<Option<Tag>, string>>;
  transceive(apdu: Uint8Array): Promise<Result<Uint8Array, string>>;
  release(): Promise<Result<true, string>>;
};

const bytesOf = (value: unknown): Uint8Array | undefined =>
  Array.isArray(value) && value.every((each) => typeof each === "number") ? Uint8Array.from(value) : undefined;

/** The `v` of an `a{sv}` entry, written as `{ signature, value }`. */
const variant = (dict: unknown, key: string): unknown => {
  if (typeof dict !== "object" || dict === null || !(key in dict)) return undefined;
  const entry: unknown = (dict as Record<string, unknown>)[key];
  return typeof entry === "object" && entry !== null && "value" in entry ? entry.value : undefined;
};

/** Poll's answer, an `a{sv}` of uid, protocol and technology. */
export const tagOf = (body: readonly unknown[]): Tag | undefined => {
  const [dict] = body;
  const uid = bytesOf(variant(dict, "uid"));
  const protocol = variant(dict, "protocol");
  const technology = variant(dict, "technology");
  if (uid === undefined || typeof protocol !== "number" || typeof technology !== "number") return undefined;
  return { uid, protocol, technology };
};

const message = (error: SystemError): string => error.message;

export const plugdReader = (bus: Pick<Dbus, "call">): Reader => {
  const call = (member: string, signature = "", body: readonly unknown[] = []) =>
    bus.call({ bus: Bus.System, destination: SERVICE, path: PATH, interface: INTERFACE, member, signature, body });
  return {
    acquire: async () => (await call("Acquire")).map(() => true as const).mapErr(message),
    release: async () => (await call("Release")).map(() => true as const).mapErr(message),
    poll: async (seconds) =>
      (await call("Poll", "d", [seconds])).match({
        Ok: ({ body }) => {
          const tag = tagOf(body);
          return tag === undefined ? Err("the reader answered Poll with something else") : Ok(Some(tag));
        },
        Err: (error) => (error.message.startsWith(NO_TAG) ? Ok(None<Tag>()) : Err(message(error))),
      }),
    transceive: async (apdu) =>
      (await call("Transceive", "ay", [Array.from(apdu)])).mapErr(message).andThen(({ body }) => {
        const answer = bytesOf(body[0]);
        return answer === undefined ? Err("the reader answered Transceive with something else") : Ok(answer);
      }),
  };
};

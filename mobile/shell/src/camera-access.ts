/**
 * Whether pages and apps get the camera at all. xdg-desktop-portal asks once,
 * before the first of them does, and keeps the answer in its permission
 * store: after a no, or a Back, each finds no camera and nobody is asked
 * again. See query_permission_sync in its src/camera.c.
 */
import type { Result } from "@cprussin/option-result";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus, type SystemError } from "@domicile-desktop/sdk/system";
import { watchService } from "@domicile-svelte/svelte";

const SERVICE = "org.freedesktop.impl.portal.PermissionStore";
const TABLE = "devices";
const CAMERA = "camera";
/** The app the portal takes everything outside a sandbox for. */
const ANY_APP = "";

const call = (dbus: Pick<Dbus, "call">, member: string, signature: string, body: readonly unknown[]) =>
  dbus.call({
    bus: Bus.Session,
    destination: SERVICE,
    path: "/org/freedesktop/impl/portal/PermissionStore",
    interface: SERVICE,
    member,
    signature,
    body,
  });

/** The answer in a `Lookup` reply, `a{sas}v`; undefined before the portal asked. */
export const answerOf = ([permissions]: readonly unknown[]): boolean | undefined => {
  const stored = (permissions as Readonly<Record<string, unknown>> | undefined)?.[ANY_APP];
  const [answer] = Array.isArray(stored) ? (stored as unknown[]) : [];
  return answer === "yes" ? true : answer === "no" ? false : undefined;
};

/** Tells the answer now and after each change; undefined while there is none. */
export const watchCameraAccess = (
  dbus: Pick<Dbus, "call" | "match">,
  onAnswer: (answer: boolean | undefined) => void,
): (() => void) =>
  watchService({
    dbus,
    bus: Bus.Session,
    sender: SERVICE,
    tag: "camera access",
    read: async () =>
      // The store refuses to look up what it does not have.
      (await call(dbus, "Lookup", "ss", [TABLE, CAMERA])).match({
        Ok: ({ body }) => answerOf(body),
        Err: () => undefined,
      }),
    onValue: onAnswer,
  });

/** Answers for the user, before the portal asks or after. */
export const setCameraAccess = (
  dbus: Pick<Dbus, "call">,
  allowed: boolean,
): Promise<Result<NonNullable<unknown>, SystemError>> =>
  call(dbus, "SetPermission", "sbssas", [TABLE, true, CAMERA, ANY_APP, [allowed ? "yes" : "no"]]);

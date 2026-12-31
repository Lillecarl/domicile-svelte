import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";
import { failed, InOrder } from "@domicile-svelte/svelte";

/** The notifications of the shell itself: the desktop's own service lists them as any app's. */
export type Notice = {
  readonly app: string;
  readonly icon: string;
  readonly summary: string;
  readonly body: string;
};

type Caller = Pick<Dbus, "call">;

const call = (dbus: Caller, member: string, signature: string, body: unknown[]) =>
  dbus.call({
    bus: Bus.Session,
    destination: "org.freedesktop.Notifications",
    path: "/org/freedesktop/Notifications",
    interface: "org.freedesktop.Notifications",
    member,
    signature,
    body,
  });

/** Posts `notice`, which a press opens. Answers its id, or undefined when it was refused. */
export const notify = async (dbus: Caller, { app, icon, summary, body }: Notice): Promise<number | undefined> =>
  (await call(dbus, "Notify", "susssasa{sv}i", [app, 0, icon, summary, body, ["default", "Open"], {}, -1])).match({
    Ok: ({ body: [id] }) => (typeof id === "number" ? id : undefined),
    Err: (error) => {
      failed(`[phone] ${app} notification`)(error);
      return undefined;
    },
  });

/** One notification that comes and goes with what it is about. */
export const notice = (dbus: Caller) => {
  // In order: a close waits for the id of the post before it.
  const steps = new InOrder();
  const fail = failed("[phone] a notification");
  let posted: number | undefined;
  const clear = async () => {
    if (posted !== undefined) {
      const id = posted;
      posted = undefined;
      // Refused when the user closed it first.
      await call(dbus, "CloseNotification", "u", [id]);
    }
  };
  return {
    is: (id: number): boolean => id === posted,
    post: (what: Notice): void => {
      steps
        .run(async () => {
          await clear();
          posted = await notify(dbus, what);
        })
        .catch(fail);
    },
    close: (): void => {
      steps.run(clear).catch(fail);
    },
  };
};

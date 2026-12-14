import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";

type Caller = Pick<Dbus, "call">;

const call = (dbus: Caller, member: string, signature: string, body: unknown[]) =>
  dbus.call({
    bus: Bus.Session,
    destination: "org.sigxcpu.Feedback",
    path: "/org/sigxcpu/Feedback",
    interface: "org.sigxcpu.Feedback",
    member,
    signature,
    body,
  });

/**
 * Runs feedbackd's `event` for `app`: its theme and profile decide whether
 * the phone vibrates or sounds, so "quiet" or "silent" turns it off.
 * `timeout` -1 is the event's own length; 0 repeats it until `endFeedback`.
 * Answers the event's id, or undefined when feedbackd refused or is absent.
 */
export const triggerFeedback = async (
  dbus: Caller,
  app: string,
  event: string,
  timeout: number,
): Promise<number | undefined> => {
  const failed = (error: unknown) => {
    console.error("[feedback]", event, error);
    return undefined;
  };
  try {
    const started = await call(dbus, "TriggerFeedback", "ssa{sv}i", [app, event, {}, timeout]);
    return started.match({
      Ok: ({ body: [id] }) => (typeof id === "number" ? id : undefined),
      Err: failed,
    });
  } catch (error) {
    return failed(error);
  }
};

/** Stops the event `triggerFeedback` answered `id` for. */
export const endFeedback = (dbus: Caller, id: number): void => {
  call(dbus, "EndFeedback", "u", [id]).catch((error: unknown) => console.error("[feedback] end", error));
};

/** A key's tap. A desk with no feedbackd answers an error, which a tap ignores. */
export const tapFeedback = (dbus: Caller): void => {
  call(dbus, "TriggerFeedback", "ssa{sv}i", ["org.domicile.ScreenKeyboard", "button-pressed", {}, -1]).catch(
    () => undefined,
  );
};

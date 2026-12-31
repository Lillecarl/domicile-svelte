import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import { Bus } from "@domicile-desktop/sdk/system";
import { failed } from "@domicile-svelte/svelte";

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
 * `profile` holds this one event to less than feedbackd's own.
 * Answers the event's id, or undefined when feedbackd refused or is absent.
 */
export const triggerFeedback = async (
  dbus: Caller,
  app: string,
  event: string,
  timeout: number,
  profile?: FeedbackProfile,
): Promise<number | undefined> => {
  const hints = profile === undefined ? {} : { profile: { signature: "s", value: profile } };
  const fail = failed("[feedback]", event);
  try {
    const started = await call(dbus, "TriggerFeedback", "ssa{sv}i", [app, event, hints, timeout]);
    return started.match({
      Ok: ({ body: [id] }) => (typeof id === "number" ? id : undefined),
      Err: fail,
    });
  } catch (error) {
    return fail(error);
  }
};

/** Stops the event `triggerFeedback` answered `id` for. */
export const endFeedback = (dbus: Caller, id: number): void => {
  call(dbus, "EndFeedback", "u", [id]).catch(failed("[feedback] end"));
};

/** feedbackd's profiles: `full` sounds and vibrates, `quiet` only vibrates, `silent` does neither. */
export type FeedbackProfile = "full" | "quiet" | "silent";

/** Sets feedbackd's profile, for every app's events, calls' rings too. */
export const setFeedbackProfile = (dbus: Caller, profile: FeedbackProfile): void => {
  dbus
    .call({
      bus: Bus.Session,
      destination: "org.sigxcpu.Feedback",
      path: "/org/sigxcpu/Feedback",
      interface: "org.freedesktop.DBus.Properties",
      member: "Set",
      signature: "ssv",
      body: ["org.sigxcpu.Feedback", "Profile", { signature: "s", value: profile }],
    })
    .then((set) => set.match({ Ok: () => undefined, Err: failed("[feedback] profile") }))
    .catch(failed("[feedback] profile"));
};

/**
 * A key's tap, as `app`'s: feedbackd's profile and the vibration strength
 * apply. A desk with no feedbackd answers an error, which a tap ignores.
 */
export const tapFeedback = (dbus: Caller, app = "org.domicile.ScreenKeyboard"): void => {
  call(dbus, "TriggerFeedback", "ssa{sv}i", [app, "button-pressed", {}, -1]).catch(() => undefined);
};
